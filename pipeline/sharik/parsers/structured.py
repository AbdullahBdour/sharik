"""Parsers for machine-readable event data: iCalendar, schema.org JSON-LD, event meta tags, RSS and link lists."""

from __future__ import annotations

import html
import json
import re
from datetime import date, datetime
from urllib.parse import urljoin

import feedparser
from bs4 import BeautifulSoup
from icalendar import Calendar

from ..normalize import to_amman_iso


def _clean(text: str | None, limit: int = 1500) -> str:
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(html.unescape(text))  # some sites double-escape (&amp;amp;)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


# ---------------- iCalendar ----------------

def parse_ical(text: str) -> list[dict]:
    """Each VEVENT -> raw dict with title/start/end/location/url/description."""
    try:
        cal = Calendar.from_ical(text)
    except ValueError:
        return []
    out = []
    for ev in cal.walk("VEVENT"):
        start = ev.get("dtstart").dt if ev.get("dtstart") else None
        end = ev.get("dtend").dt if ev.get("dtend") else None
        if start is None:
            continue
        s_iso, all_day = to_amman_iso(start)
        e_iso, _ = to_amman_iso(end) if end else (None, False)
        status = str(ev.get("status", "")).upper()
        out.append(
            {
                "title": _clean(str(ev.get("summary", "")), 300),
                "start": s_iso,
                "end": e_iso,
                "all_day": all_day or (isinstance(start, date) and not isinstance(start, datetime)),
                "location": _clean(str(ev.get("location", "")), 300) or None,
                "url": str(ev.get("url", "")) or None,
                "description": _clean(str(ev.get("description", ""))),
                "organizer_hint": _clean(str(ev.get("organizer", "")).replace("mailto:", ""), 120) or None,
                "cancelled": status == "CANCELLED",
            }
        )
    return out


# ---------------- HTML pages ----------------

def _jsonld_events(soup: BeautifulSoup) -> list[dict]:
    found = []
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except (json.JSONDecodeError, TypeError):
            continue
        stack = data if isinstance(data, list) else [data]
        while stack:
            node = stack.pop()
            if isinstance(node, dict):
                types = node.get("@type")
                types = types if isinstance(types, list) else [types]
                if any(isinstance(t, str) and t.endswith("Event") for t in types):
                    found.append(node)
                for key in ("@graph", "itemListElement", "item"):
                    if key in node:
                        v = node[key]
                        stack.extend(v if isinstance(v, list) else [v])
            elif isinstance(node, list):
                stack.extend(node)
    return found


def _jsonld_to_raw(node: dict, base: str) -> dict:
    loc = node.get("location") or {}
    loc = loc[0] if isinstance(loc, list) and loc else loc
    venue, address, online = None, None, False
    if isinstance(loc, dict):
        online = "VirtualLocation" in str(loc.get("@type", ""))
        venue = loc.get("name")
        addr = loc.get("address")
        address = addr if isinstance(addr, str) else " ".join(str(v) for k, v in (addr or {}).items() if not k.startswith("@"))
    if "OnlineEventAttendanceMode" in str(node.get("eventAttendanceMode", "")):
        online = True
    org = node.get("organizer") or {}
    org = org[0] if isinstance(org, list) and org else org
    offers = node.get("offers") or {}
    offers = offers[0] if isinstance(offers, list) and offers else offers
    price = None
    if node.get("isAccessibleForFree") is True:
        price = "free"
    elif isinstance(offers, dict) and offers.get("price") not in (None, ""):
        try:
            price = "free" if float(offers["price"]) == 0 else "paid"
        except (TypeError, ValueError):
            price = None
    image = node.get("image")
    image = image[0] if isinstance(image, list) and image else image
    image = image.get("url") if isinstance(image, dict) else image
    s_iso, all_day = to_amman_iso(node.get("startDate"))
    e_iso, _ = to_amman_iso(node.get("endDate"))
    return {
        "title": _clean(node.get("name"), 300),
        "start": s_iso,
        "end": e_iso,
        "all_day": all_day,
        "location": " ".join(x for x in [venue, address] if x) or None,
        "venue": venue,
        "online": online,
        "url": urljoin(base, node.get("url") or base),
        "description": _clean(node.get("description")),
        "organizer_hint": org.get("name") if isinstance(org, dict) else (org if isinstance(org, str) else None),
        "price": price,
        "image": image,
        "cancelled": "Cancelled" in str(node.get("eventStatus", "")),
        "postponed": "Postponed" in str(node.get("eventStatus", "")),
    }


def parse_page(html: str, url: str) -> dict:
    """Extract everything useful from an event page.

    -> {"structured": [raw events from JSON-LD/meta], "ical_links": [...], "text": str, "title": str, "image": str|None}
    """
    soup = BeautifulSoup(html, "lxml")
    structured = [_jsonld_to_raw(n, url) for n in _jsonld_events(soup)]

    def meta(*names):
        for n in names:
            tag = soup.find("meta", attrs={"property": n}) or soup.find("meta", attrs={"name": n})
            if tag and tag.get("content"):
                return tag["content"].strip()
        return None

    title = meta("og:title", "twitter:title") or (soup.title.string.strip() if soup.title and soup.title.string else "")
    image = meta("og:image", "twitter:image")
    # Event meta tags used by community platforms (e.g. GDG / Startup Grind pages).
    start_meta = meta("event:start_time", "meta-event:start_time", "og:event:start_time")
    if start_meta and not structured:
        s_iso, all_day = to_amman_iso(start_meta)
        e_iso, _ = to_amman_iso(meta("event:end_time", "meta-event:end_time"))
        if s_iso:
            structured.append({"title": _clean(title, 300), "start": s_iso, "end": e_iso, "all_day": all_day, "url": url, "description": _clean(meta("og:description", "description")), "image": image, "partial": True})

    ical_links = []
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if re.search(r"(\.ics(\?|$)|/ical/?($|\?)|/ical$|format=ical)", href, re.I):
            ical_links.append(urljoin(url, href))

    for t in soup(["script", "style", "noscript", "svg", "nav", "footer", "header", "form"]):
        t.decompose()
    main = soup.find("main") or soup.find("article") or soup.body or soup
    text = re.sub(r"\n\s*\n+", "\n", main.get_text("\n")).strip()
    return {"structured": structured, "ical_links": list(dict.fromkeys(ical_links)), "text": text[:6000], "title": title, "image": image}


def find_links(html: str, base: str, pattern: str, limit: int = 40, keep=None) -> list[str]:
    """Links on a listing page whose absolute URL matches `pattern` (regex).

    keep(text) -> bool, if given, screens each link by its visible text (or title attribute);
    a URL counts as kept if any of its links passes.
    """
    soup = BeautifulSoup(html, "lxml")
    rx = re.compile(pattern)
    texts: dict[str, str] = {}
    for a in soup.find_all("a", href=True):
        u = urljoin(base, a["href"]).split("#")[0]
        if not rx.search(u):
            continue
        t = _clean(a.get_text(" ") or a.get("title") or "", 300)
        texts[u] = (texts.get(u, "") + " " + t).strip()
    out = []
    for u, t in texts.items():
        if keep is None or keep(t):
            out.append(u)
        if len(out) >= limit:
            break
    return out


def parse_rss(text: str, limit: int = 40) -> list[dict]:
    feed = feedparser.parse(text)
    out = []
    for e in feed.entries[:limit]:
        out.append({"url": e.get("link"), "title": _clean(e.get("title"), 300), "summary": _clean(e.get("summary"))})
    return out
