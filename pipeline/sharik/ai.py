"""AI extraction for pages and posters that have no machine-readable event data.

The model is asked for strict JSON through a tool schema and told to leave anything it can't see as null.
Dates found in structured data always win over AI-read dates (see pipeline.merge).
"""

from __future__ import annotations

import json
import logging
import os

from .model import EVENT_TYPES, FIELDS

log = logging.getLogger(__name__)
MODEL = os.environ.get("SHARIK_MODEL", "claude-haiku-5-5")

TOOL = {
    "name": "report_events",
    "description": "Report upcoming events announced on the page. Use null for anything not explicitly stated.",
    "input_schema": {
        "type": "object",
        "properties": {
            "is_announcement": {"type": "boolean", "description": "True only if the page announces or invites to an event that has not happened yet. News reports about past events are false."},
            "events": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string", "description": "Event name as written on the page (keep its language)."},
                        "summary_ar": {"type": "string", "description": "One or two sentences in Arabic: what it is and who it is for. No marketing language."},
                        "start_date": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
                        "start_time": {"type": ["string", "null"], "description": "HH:MM 24h, local Jordan time"},
                        "end_date": {"type": ["string", "null"]},
                        "end_time": {"type": ["string", "null"]},
                        "city": {"type": ["string", "null"], "description": "City in Jordan, or 'online'"},
                        "venue": {"type": ["string", "null"]},
                        "online": {"type": "boolean"},
                        "organizer": {"type": ["string", "null"], "description": "Main organizing body (not sponsors)."},
                        "organizer_type": {"type": "string", "enum": ["government", "academic", "private", "nonprofit", "community", "other"]},
                        "price": {"type": "string", "enum": ["free", "paid", "unknown"]},
                        "event_type": {"type": "string", "enum": EVENT_TYPES},
                        "fields": {"type": "array", "items": {"type": "string", "enum": FIELDS}},
                        "registration_url": {"type": ["string", "null"]},
                        "registration_deadline": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
                        "status": {"type": "string", "enum": ["scheduled", "cancelled", "postponed"]},
                        "evidence": {"type": "string", "description": "Short quote from the page/poster that states the date."},
                        "confidence": {"type": "number", "description": "0-1: how sure you are every non-null field is correct."},
                    },
                    "required": ["title", "summary_ar", "start_date", "online", "organizer_type", "price", "event_type", "fields", "status", "evidence", "confidence"],
                },
            },
        },
        "required": ["is_announcement", "events"],
    },
}

SYSTEM = """You extract event listings for Sharik, a directory of professional events in Jordan (hackathons, conferences, workshops, competitions, meetups...).
Rules:
- Today is {today} (Asia/Amman). Only report events that start today or later.
- Report only what the page or poster states. Never guess dates, prices or places. If the year is missing, use the next occurrence after today and lower confidence.
- A news article describing an event that already took place is NOT an announcement.
- Events outside Jordan are excluded unless they are online and organized by a Jordanian body.
- 'free' only if the text says so (free, مجاني, No admission charge). 'paid' only if a fee is stated.
- organizer_type: government = ministries, public agencies and authorities; academic = universities and their clubs/student branches; private = companies; nonprofit = NGOs/foundations/international agencies; community = volunteer groups like GDG, IEEE sections, meetups.
- fields: pick all that apply from the list; 'tech' for general IT/software.
- confidence: below 0.6 if anything important is unclear."""


class Extractor:
    def __init__(self, api_key: str | None = None):
        self.api_key = api_key or os.environ.get("ANTHROPIC_API_KEY")
        self.client = None
        self.calls = 0
        if self.api_key:
            import anthropic

            self.client = anthropic.Anthropic(api_key=self.api_key)

    @property
    def enabled(self) -> bool:
        return self.client is not None

    def extract(self, *, url: str, title: str, text: str, image: str | None, today: str, hint: str | None = None) -> dict:
        """-> {"is_announcement": bool, "events": [...]} ; empty result when disabled or on error."""
        if not self.enabled:
            return {"is_announcement": False, "events": []}
        content: list[dict] = []
        if image and image.startswith("http"):
            content.append({"type": "image", "source": {"type": "url", "url": image}})
        body = f"URL: {url}\nPage title: {title}\n"
        if hint:
            body += f"Known facts from structured data (trust these): {hint}\n"
        body += f"\nPage text:\n{text[:5000]}"
        content.append({"type": "text", "text": body})
        try:
            self.calls += 1
            msg = self.client.messages.create(
                model=MODEL,
                max_tokens=1500,
                system=SYSTEM.format(today=today),
                tools=[TOOL],
                tool_choice={"type": "tool", "name": "report_events"},
                messages=[{"role": "user", "content": content}],
            )
        except Exception as e:  # network, quota, bad image URL...
            if image and "image" in str(e).lower():
                return self.extract(url=url, title=title, text=text, image=None, today=today, hint=hint)
            log.warning("AI extraction failed for %s: %s", url, e)
            return {"is_announcement": False, "events": [], "error": str(e)}
        for block in msg.content:
            if getattr(block, "type", "") == "tool_use":
                data = block.input if isinstance(block.input, dict) else json.loads(block.input)
                data.setdefault("events", [])
                return data
        return {"is_announcement": False, "events": []}
