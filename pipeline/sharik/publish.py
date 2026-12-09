"""Write what the website reads: data/events.json, calendar feeds (.ics) per field, and an RSS feed."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

from icalendar import Calendar
from icalendar import Event as IEvent

from .model import FIELDS, Event
from .pipeline import ARCHIVE_DAYS, REFRESH_HOURS, Pipeline

PUBLIC_FIELDS = [
    "id", "title", "description", "start", "end", "all_day", "city", "venue", "online", "organizer", "organizer_type",
    "is_government", "university", "price", "event_type", "fields", "registration_url", "registration_deadline", "url", "image",
    "sources", "status", "last_checked", "first_seen",
]


def visible(ev: Event, now: datetime) -> bool:
    if ev.status in ("removed", "needs_check"):
        return False  # never show something we can no longer confirm
    if ev.status == "past":
        return ev.end_dt >= now - timedelta(days=ARCHIVE_DAYS)
    return True


def build_ics(events: list[Event], name: str, site_url: str) -> bytes:
    cal = Calendar()
    cal.add("prodid", "-//Sharik//Jordan events//AR")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", name)
    cal.add("x-wr-timezone", "Asia/Amman")
    cal.add("refresh-interval;value=duration", f"PT{REFRESH_HOURS}H")
    for ev in events:
        ie = IEvent()
        ie.add("uid", f"{ev.id}@sharik")
        ie.add("summary", ev.title)
        if ev.all_day:
            ie.add("dtstart", ev.start_dt.date())
            ie.add("dtend", (ev.end_dt.date() + timedelta(days=1)))
        else:
            ie.add("dtstart", ev.start_dt)
            ie.add("dtend", ev.end_dt if ev.end else ev.start_dt + timedelta(hours=2))
        loc = ", ".join(x for x in [ev.venue, ev.city if ev.city != "online" else "Online"] if x)
        if loc:
            ie.add("location", loc)
        ie.add("url", ev.registration_url or ev.url)
        ie.add("description", f"{ev.description}\n\n{site_url}#/e/{ev.id}".strip())
        if ev.status == "cancelled":
            ie.add("status", "CANCELLED")
        cal.add_component(ie)
    return cal.to_ical()


def build_rss(events: list[Event], site_url: str) -> str:
    items = []
    for ev in sorted(events, key=lambda e: e.first_seen or e.start, reverse=True)[:50]:
        items.append(
            "<item>"
            f"<title>{escape(ev.title)}</title>"
            f"<link>{escape(site_url)}#/e/{ev.id}</link>"
            f"<guid isPermaLink=\"false\">{ev.id}</guid>"
            f"<pubDate>{format_datetime(datetime.fromisoformat(ev.first_seen or ev.start))}</pubDate>"
            f"<description>{escape(ev.description or '')}</description>"
            "</item>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'
        f"<title>شارك — فعاليات الأردن</title><link>{escape(site_url)}</link>"
        "<description>أحدث الفعاليات المهنية في الأردن</description>" + "".join(items) + "</channel></rss>"
    )


def followed_organizations(p: Pipeline, upcoming: list[Event]) -> list[dict]:
    """Every organization Sharik follows (from its sources) plus any organizer with an event, with upcoming counts.
    The site lists all of them, so a student can find a club even in a week when it has nothing scheduled."""
    orgs: dict[str, dict] = {}
    for s in p.cfg["sources"]:
        if s.get("enabled", True) is False or not s.get("organizer"):
            continue
        if s.get("professional") and s.get("organizer_type") in ("community", "academic"):
            name, kind, gov = s["organizer"], s["organizer_type"], bool(s.get("government", False))
        else:
            name, kind, gov = p.orgs.classify(s["organizer"], s.get("url"), s.get("organizer_type"))
        orgs.setdefault(name, {"name": name, "type": kind, "gov": gov, "upcoming": 0})
    for e in upcoming:
        if e.organizer:
            o = orgs.setdefault(e.organizer, {"name": e.organizer, "type": e.organizer_type, "gov": e.is_government, "upcoming": 0})
            o["upcoming"] += 1
    return sorted(orgs.values(), key=lambda o: (-o["upcoming"], o["name"]))


def publish(p: Pipeline, out_dir: Path, site_url: str) -> dict:
    now = p.now
    shown = sorted((e for e in p.events.values() if visible(e, now)), key=lambda e: e.start)
    upcoming = [e for e in shown if e.status != "past"]
    meta = {
        "generated_at": now.isoformat(),
        "next_refresh_at": (now + timedelta(hours=REFRESH_HOURS)).isoformat(),
        "refresh_hours": REFRESH_HOURS,
        "counts": {"upcoming": len(upcoming), "archive": len(shown) - len(upcoming)},
        "sources": [
            {"id": s["id"], "name": s["name"], "url": s.get("home") or s["url"], **{k: v for k, v in p.state["sources"].get(s["id"], {}).items() if k in ("ok", "found")}}
            for s in p.cfg["sources"] if s.get("enabled", True)
        ],
    }
    meta["organizations"] = followed_organizations(p, upcoming)
    out_dir.mkdir(parents=True, exist_ok=True)
    payload = {"meta": meta, "events": [{k: v for k, v in e.to_dict().items() if k in PUBLIC_FIELDS} for e in shown]}
    (out_dir / "events.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    feeds = out_dir / "feeds"
    feeds.mkdir(exist_ok=True)
    (feeds / "all.ics").write_bytes(build_ics(upcoming, "شارك — كل الفعاليات", site_url))
    for f in FIELDS:
        sel = [e for e in upcoming if f in e.fields]
        (feeds / f"{f}.ics").write_bytes(build_ics(sel, f"شارك — {f}", site_url))
    (feeds / "rss.xml").write_text(build_rss(upcoming, site_url), encoding="utf-8")
    return meta
