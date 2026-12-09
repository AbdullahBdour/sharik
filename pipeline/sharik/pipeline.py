"""One full refresh: collect from every source, normalize, check, de-duplicate, update lifecycles, publish.

Designed to run unattended every 6 hours. Nothing is published unless it passes the accuracy gate.
"""

from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path

import yaml
from rapidfuzz import fuzz

from .ai import Extractor
from .fetch import Fetcher, content_hash
from .model import Event
from .normalize import (
    OrgRegistry,
    detect_city,
    detect_fields,
    detect_type,
    detect_university,
    clean_text,
    safe_url,
    fold,
    normalize_city,
    normalize_price,
    now_amman,
    professional_check,
    title_looks_like_event,
    to_amman_iso,
)
from .parsers.structured import find_links, parse_ical, parse_page, parse_rss

log = logging.getLogger("sharik")

AI_MIN_CONFIDENCE = 0.75
MAX_AHEAD_DAYS = 400
ARCHIVE_DAYS = 60          # past events stay visible in the archive this long
FORGET_DAYS = 180          # and are dropped from state after this
REFRESH_HOURS = 6
PARSER_VERSION = "4"       # bump when parsing/normalizing changes, so cached pages are re-read once


@dataclass
class RunStats:
    sources_ok: int = 0
    sources_failed: list = field(default_factory=list)
    pages_fetched: int = 0
    pages_unchanged: int = 0
    ai_calls: int = 0
    candidates: int = 0
    held: list = field(default_factory=list)
    new: int = 0
    updated: int = 0


class Pipeline:
    def __init__(self, root: Path, fetcher: Fetcher | None = None, extractor: Extractor | None = None, now: datetime | None = None):
        self.root = root
        self.cfg = yaml.safe_load((root / "pipeline" / "sources.yaml").read_text(encoding="utf-8"))
        self.orgs = OrgRegistry(yaml.safe_load((root / "pipeline" / "organizations.yaml").read_text(encoding="utf-8")))
        self.fetcher = fetcher or Fetcher()
        self.ai = extractor or Extractor()
        self.now = now or now_amman()
        self.state_path = root / "data" / "state.json"
        self.state = json.loads(self.state_path.read_text(encoding="utf-8")) if self.state_path.exists() else {"events": {}, "pages": {}, "sources": {}}
        self.events: dict[str, Event] = {k: Event.from_dict(v) for k, v in self.state["events"].items()}
        self.stats = RunStats()

    # ------------------------------------------------------------------ collect

    def collect(self) -> list[tuple[dict, dict]]:
        """-> [(raw_event, source_cfg)] from every enabled source."""
        out: list[tuple[dict, dict]] = []
        for src in self.cfg["sources"]:
            if src.get("enabled", True) is False:
                continue
            try:
                items = self._collect_source(src)
                out.extend((item, src) for item in items)
                self.state["sources"][src["id"]] = {"ok": True, "checked": self.now.isoformat(), "found": len(items)}
                self.stats.sources_ok += 1
            except Exception as e:  # one broken source must never stop the run
                log.exception("source %s failed", src["id"])
                self.state["sources"][src["id"]] = {"ok": False, "checked": self.now.isoformat(), "error": str(e)[:200]}
                self.stats.sources_failed.append(src["id"])
        return out

    def _collect_source(self, src: dict) -> list[dict]:
        kind = src["kind"]
        if kind == "ical":
            r = self.fetcher.get(src["url"])
            if r is None or r.status_code != 200:
                raise RuntimeError(f"HTTP {getattr(r, 'status_code', 'error')}")
            return [dict(x, method="structured", confidence=0.95, page=x.get("url") or src["url"]) for x in parse_ical(r.text)]

        if kind == "rss":
            r = self.fetcher.get(src["url"])
            if r is None or r.status_code != 200:
                raise RuntimeError(f"HTTP {getattr(r, 'status_code', 'error')}")
            entries = parse_rss(r.text, src.get("max_pages", 25))
            if src.get("title_filter"):
                entries = [e for e in entries if title_looks_like_event(e.get("title"))]
            pages = [e["url"] for e in entries if e.get("url")]
        elif kind == "html":
            r = self.fetcher.get(src["url"])
            if r is None or r.status_code != 200:
                raise RuntimeError(f"HTTP {getattr(r, 'status_code', 'error')}")
            # News listings: only headlines that may announce an upcoming professional event are opened (saves AI calls).
            keep = title_looks_like_event if src.get("title_filter") else None
            pages = find_links(r.text, src["url"], src["link_pattern"], src.get("max_pages", 25), keep=keep)
        elif kind == "page":
            pages = [src["url"]]
        else:
            raise ValueError(f"unknown source kind {kind}")

        items: list[dict] = []
        for page_url in pages:
            items.extend(self._process_page(page_url, src))
        return items

    def _process_page(self, url: str, src: dict) -> list[dict]:
        r = self.fetcher.get(url)
        cache = self.state["pages"].get(url)
        if r is None:
            return cache["raw"] if cache else []  # temporary failure: keep what we knew
        if r.status_code in (404, 410):
            self.state["pages"][url] = {"gone": True, "checked": self.now.isoformat(), "raw": []}
            return []
        if r.status_code != 200:
            return cache["raw"] if cache else []
        self.stats.pages_fetched += 1
        page = parse_page(r.text, url)
        h = content_hash(PARSER_VERSION + page["text"] + json.dumps(page["structured"], sort_keys=True, ensure_ascii=False))
        if cache and cache.get("hash") == h and not cache.get("gone"):
            self.stats.pages_unchanged += 1
            cache["checked"] = self.now.isoformat()
            return cache["raw"]

        raw: list[dict] = []
        complete = [s for s in page["structured"] if not s.get("partial")]
        if complete:
            raw = [dict(s, method="structured", confidence=0.95, page=url) for s in complete]
        else:
            for link in page["ical_links"][:3]:
                ir = self.fetcher.get(link)
                if ir is not None and ir.status_code == 200:
                    raw.extend(dict(x, method="structured", confidence=0.95, page=url, url=x.get("url") or url) for x in parse_ical(ir.text))
            if not raw:
                partial = page["structured"][0] if page["structured"] else None
                raw = self._ai(url, page, src, partial)
                if raw is None:
                    # AI unavailable (no key, free quota used up, error): don't cache, so the page is read next run.
                    return cache["raw"] if cache else []
            elif self.ai.enabled:
                raw = [self._enrich(x, url, page) for x in raw]

        self.state["pages"][url] = {"hash": h, "checked": self.now.isoformat(), "raw": raw}
        return raw

    def _ai(self, url: str, page: dict, src: dict, partial: dict | None) -> list[dict]:
        if not self.ai.enabled:
            # Without AI we only trust fully structured data; a bare start time is not enough to publish.
            return None
        hint = None
        if partial:
            hint = f"start={partial['start']}" + (f", end={partial['end']}" if partial.get("end") else "")
        result = self.ai.extract(url=url, title=page["title"], text=page["text"], image=page["image"], today=self.now.date().isoformat(), hint=hint)
        if result.get("skipped"):
            return None
        if not result.get("is_announcement"):
            return []
        out = []
        for e in result["events"]:
            raw = self._from_ai(e, url, page)
            if partial:  # structured date beats AI-read date
                raw["start"], raw["end"], raw["all_day"] = partial["start"], partial.get("end"), partial.get("all_day", False)
                raw["confidence"] = max(raw["confidence"], 0.9)
                raw["method"] = "structured+ai"
            out.append(raw)
        return out

    def _from_ai(self, e: dict, url: str, page: dict) -> dict:
        from datetime import time as dtime

        def combine(d, t):
            if not d:
                return None, False
            if t:
                h, m = (t.split(":") + ["0"])[:2]
                return to_amman_iso(f"{d}T{int(h):02d}:{int(m):02d}:00")
            return to_amman_iso(d, None)

        start, all_day = combine(e.get("start_date"), e.get("start_time"))
        end, _ = combine(e.get("end_date") or (e.get("start_date") if e.get("end_time") else None), e.get("end_time"))
        deadline, _ = to_amman_iso(e.get("registration_deadline"), dtime(23, 59)) if e.get("registration_deadline") else (None, False)
        return {
            "title": e.get("title", "").strip(),
            "professional": e.get("is_professional"),
            "description": e.get("summary_ar") or "",
            "start": start,
            "end": end,
            "all_day": all_day,
            "city": e.get("city"),
            "venue": e.get("venue"),
            "location": e.get("venue"),
            "online": bool(e.get("online")),
            "organizer_hint": e.get("organizer"),
            "organizer_type_hint": e.get("organizer_type"),
            "price": e.get("price"),
            "event_type": e.get("event_type"),
            "fields": e.get("fields") or [],
            "registration_url": e.get("registration_url"),
            "registration_deadline": deadline,
            "cancelled": e.get("status") == "cancelled",
            "postponed": e.get("status") == "postponed",
            "evidence": e.get("evidence", ""),
            "url": url,
            "image": page.get("image"),
            "method": "ai",
            "confidence": float(e.get("confidence") or 0),
            "page": url,
        }

    def _enrich(self, raw: dict, url: str, page: dict) -> dict:
        """Structured events: ask AI only for classification (type, fields, organizer, price, Arabic summary). Dates stay."""
        result = self.ai.extract(url=url, title=raw.get("title") or page["title"], text=(raw.get("description") or "") + "\n" + page["text"], image=None, today=self.now.date().isoformat(), hint=f"start={raw['start']}")
        if result.get("events"):
            e = result["events"][0]
            raw = dict(raw)
            raw.setdefault("organizer_hint", e.get("organizer"))
            raw["organizer_type_hint"] = e.get("organizer_type")
            raw["event_type"] = e.get("event_type")
            raw["fields"] = e.get("fields") or []
            raw["professional"] = e.get("is_professional")
            if not raw.get("price") and e.get("price") != "unknown":
                raw["price"] = e.get("price")
            if e.get("summary_ar"):
                raw["description"] = e["summary_ar"]
            raw["registration_url"] = raw.get("registration_url") or e.get("registration_url")
        return raw

    # ------------------------------------------------------------------ normalize + gate

    def to_event(self, raw: dict, src: dict) -> tuple[Event | None, str | None]:
        """Normalize a raw item. -> (event, None) when it passes the accuracy gate, else (None, reason)."""
        title = clean_text(raw.get("title"), 200)
        if len(title) < 4:
            return None, "missing title"
        if not raw.get("start"):
            return None, "missing date"
        start = datetime.fromisoformat(raw["start"])
        end = datetime.fromisoformat(raw["end"]) if raw.get("end") else None
        if end and end < start:
            end = None
        if start > self.now + timedelta(days=MAX_AHEAD_DAYS):
            return None, "date too far ahead (likely misread)"

        city = normalize_city(raw.get("city")) or detect_city(raw.get("location"), raw.get("venue"), title) or src.get("default_city")
        online = bool(raw.get("online")) or city == "online"
        if online and not city:
            city = "online"
        if not city:
            return None, "no location in Jordan"
        if raw.get("method") == "ai":
            if raw["confidence"] < AI_MIN_CONFIDENCE:
                return None, f"low confidence {raw['confidence']:.2f}"
            if not any(ch.isdigit() for ch in raw.get("evidence", "")):
                return None, "no date evidence"

        # A club or community page is always organized by that club; platforms often report themselves
        # ("Google Developer Groups") or a host's personal name instead. News sites can announce other bodies' events.
        own_page = src.get("organizer") and src.get("organizer_type") in ("community", "academic")
        if own_page and src.get("professional"):
            # A club's own page: keep the club's name ("GDG on Campus Hashemite University"), never rename it to its university.
            org_name, org_type, is_gov = src["organizer"], src["organizer_type"], bool(src.get("government", False))
        else:
            org_name = src["organizer"] if own_page else (raw.get("organizer_hint") or src.get("organizer"))
            hint_type = src.get("organizer_type") if own_page else (raw.get("organizer_type_hint") or src.get("organizer_type"))
            org_name, org_type, is_gov = self.orgs.classify(org_name, raw.get("url") or src.get("url"), hint_type)
        university = src.get("university") or detect_university(org_name, raw.get("venue"), raw.get("location"), title)

        text_blob = " ".join(str(x) for x in [title, raw.get("description")] if x)
        status = "cancelled" if raw.get("cancelled") else "postponed" if raw.get("postponed") else "upcoming"
        ev = Event(
            title=title,
            description=clean_text(raw.get("description"), 600),
            start=start.isoformat(),
            end=end.isoformat() if end else None,
            all_day=bool(raw.get("all_day")),
            city=city,
            venue=clean_text(raw.get("venue") or raw.get("location"), 200) or None,
            online=online,
            organizer=org_name,
            organizer_type=org_type,
            is_government=is_gov,
            university=university,
            price=normalize_price(raw.get("price"), text_blob),
            event_type=detect_type(raw.get("event_type"), title, raw.get("description")),
            fields=detect_fields(raw.get("fields") or src.get("fields"), title, raw.get("description")),
            registration_url=safe_url(raw.get("registration_url")) or safe_url(raw.get("url")),
            registration_deadline=raw.get("registration_deadline"),
            url=safe_url(raw.get("url")) or safe_url(raw.get("page")) or src["url"],
            image=safe_url(raw.get("image")),
            sources=[{"id": src["id"], "name": src["name"], "url": raw.get("page") or src["url"]}],
            status=status,
            confidence=float(raw.get("confidence", 0.95)),
            method=raw.get("method", "structured"),
        )
        # Professional only: no matches, concerts, festivals or general-public nights (see normalize.professional_check).
        if raw.get("professional") is False:
            return None, "not a professional event (AI)"
        reason = professional_check(ev.title, ev.description, ev.event_type, ev.fields, trusted=bool(src.get("professional")))
        if reason:
            return None, reason
        if ev.end_dt < self.now - timedelta(hours=1) and status == "upcoming":
            ev.status = "past"
        return ev, None

    # ------------------------------------------------------------------ de-duplicate + merge

    @staticmethod
    def make_id(ev: Event) -> str:
        key = fold(ev.title)[:80] + "|" + ev.start[:10] + "|" + (ev.city or "")
        return hashlib.sha1(key.encode()).hexdigest()[:12]

    def find_existing(self, ev: Event) -> Event | None:
        for old in self.events.values():
            if ev.registration_url and old.registration_url and ev.registration_url.rstrip("/") == old.registration_url.rstrip("/"):
                return old
            if ev.url and old.url and ev.url.rstrip("/") == old.url.rstrip("/") and old.start[:10] == ev.start[:10]:
                return old
            same_day = old.start[:10] == ev.start[:10]
            close_city = old.city == ev.city or "online" in (old.city, ev.city)
            if same_day and close_city and fuzz.token_set_ratio(fold(old.title), fold(ev.title)) >= 85:
                return old
        return None

    def merge(self, ev: Event) -> str:
        """Add a new event or fold it into the matching one. -> id of the stored event."""
        now = self.now.isoformat()
        old = self.find_existing(ev)
        if old is None:
            ev.id = self.make_id(ev)
            ev.first_seen = ev.last_seen = ev.last_checked = now
            self.events[ev.id] = ev
            self.stats.new += 1
            return ev.id
        changed = False
        if old.status in ("needs_check", "removed") and ev.status != old.status:
            old.status, changed = ev.status, True
        # Dates/places from structured data are more reliable than AI-read ones.
        prefer_new = ev.method.startswith("structured") or not old.method.startswith("structured")
        # Organizer fields come from our own deterministic rules, so the latest run is always right.
        for f in ("organizer", "organizer_type", "is_government", "university"):
            if getattr(ev, f) != getattr(old, f) and getattr(ev, f) not in (None, ""):
                setattr(old, f, getattr(ev, f))
                changed = True
        for f in ("title", "start", "end", "venue", "city", "status"):
            new_v, old_v = getattr(ev, f), getattr(old, f)
            if new_v and new_v != old_v and (prefer_new or not old_v):
                setattr(old, f, new_v)
                changed = True
        for f in ("description", "registration_url", "registration_deadline", "image", "organizer"):
            if not getattr(old, f) and getattr(ev, f):
                setattr(old, f, getattr(ev, f))
                changed = True
        if old.price == "unknown" and ev.price != "unknown":
            old.price, changed = ev.price, True
        old.fields = sorted(set(old.fields + ev.fields) - ({"other"} if len(set(old.fields + ev.fields)) > 1 else set()))
        for s in ev.sources:
            if s["url"] not in {x["url"] for x in old.sources}:
                old.sources.append(s)
        old.confidence = max(old.confidence, ev.confidence)
        old.last_seen = old.last_checked = now
        old.misses = 0
        if changed:
            self.stats.updated += 1
        return old.id

    # ------------------------------------------------------------------ lifecycle

    def update_lifecycle(self, seen_ids: set[str]) -> None:
        failed = set(self.stats.sources_failed)
        trusted = {s["id"] for s in self.cfg["sources"] if s.get("professional")}
        for ev in list(self.events.values()):
            # Events saved before a rule changed are checked again, so nothing off-topic lingers.
            if ev.status in ("upcoming", "postponed", "needs_check") and professional_check(
                ev.title, ev.description, ev.event_type, ev.fields, trusted=any(s["id"] in trusted for s in ev.sources)
            ):
                ev.status = "removed"
                continue
            if ev.end_dt < self.now - timedelta(days=FORGET_DAYS):
                del self.events[ev.id]
                continue
            if ev.status in ("upcoming", "postponed", "needs_check") and ev.end_dt < self.now - timedelta(hours=1):
                ev.status = "past"
                continue
            if ev.id in seen_ids or ev.status in ("past", "removed"):
                continue
            # Not listed this run. Only count it as missing if its source was actually checked successfully.
            if all(s["id"] in failed for s in ev.sources):
                continue
            ev.misses += 1
            gone = any(self.state["pages"].get(s["url"], {}).get("gone") for s in ev.sources)
            if gone or ev.misses >= 4:  # ~1 day of absences
                ev.status = "removed"
            elif ev.misses >= 2:
                ev.status = "needs_check"

    # ------------------------------------------------------------------ run

    def run(self) -> RunStats:
        collected = self.collect()
        seen: set[str] = set()
        for raw, src in collected:
            self.stats.candidates += 1
            ev, reason = self.to_event(raw, src)
            if ev is None:
                self.stats.held.append({"title": raw.get("title"), "source": src["id"], "reason": reason})
                continue
            seen.add(self.merge(ev))
        self.update_lifecycle(seen)
        self.stats.ai_calls = self.ai.calls
        self.save()
        return self.stats

    def save(self) -> None:
        # Keep the page cache from growing forever.
        cutoff = (self.now - timedelta(days=30)).isoformat()
        self.state["pages"] = {u: p for u, p in self.state["pages"].items() if p.get("checked", "") >= cutoff}
        self.state["events"] = {k: v.to_dict() for k, v in sorted(self.events.items(), key=lambda kv: kv[1].start)}
        self.state["last_run"] = {
            "at": self.now.isoformat(),
            "stats": {k: (v if not isinstance(v, list) else len(v)) for k, v in self.stats.__dict__.items()},
            "held": self.stats.held[:100],
            "failed_sources": self.stats.sources_failed,
        }
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        self.state_path.write_text(json.dumps(self.state, ensure_ascii=False, indent=1), encoding="utf-8")
