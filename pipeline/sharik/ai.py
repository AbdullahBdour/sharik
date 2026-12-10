"""AI extraction for pages and posters that have no machine-readable event data.

Providers, in order of preference (the first one with a key is used):
  1. Google Gemini free tier  - GEMINI_API_KEY   (free: no billing account needed)
  2. Anthropic Claude          - ANTHROPIC_API_KEY (paid, optional)
With no key at all, AI extraction is off and only structured data is published.

The model must return strict JSON and leave anything it can't see as null.
Dates found in structured data always win over AI-read dates (see pipeline.merge).
"""

from __future__ import annotations

import base64
import json
import logging
import os
import re
import time

import httpx

from .model import EVENT_TYPES, FIELDS

log = logging.getLogger(__name__)

GEMINI_MODEL = os.environ.get("SHARIK_GEMINI_MODEL", "gemini-3.5-flash-lite")
ANTHROPIC_MODEL = os.environ.get("SHARIK_MODEL", "claude-haiku-5-5")
MAX_CALLS_PER_RUN = int(os.environ.get("SHARIK_MAX_AI_CALLS", "60"))
GEMINI_MIN_INTERVAL = 6.5  # seconds between calls: stays under the free tier's per-minute limit

EVENT_SCHEMA = {
    "type": "object",
    "properties": {
        "is_announcement": {"type": "boolean", "description": "True only if the page announces or invites to an event that has not happened yet. News reports about past events are false."},
        "events": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Event name as written on the page (keep its language)."},
                    "is_professional": {"type": "boolean", "description": "True only if the event teaches, trains, connects or challenges students/professionals in a field of study (see rules)."},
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
                "required": ["title", "is_professional", "summary_ar", "start_date", "online", "organizer_type", "price", "event_type", "fields", "status", "evidence", "confidence"],
            },
        },
    },
    "required": ["is_announcement", "events"],
}

SYSTEM = """You extract event listings for Sharik, a directory of PROFESSIONAL events in Jordan for university students and professionals:
conferences, workshops, trainings, hackathons, bootcamps, competitions in a field (programming, pitching, research...), career fairs, tech talks and webinars.
Rules:
- Today is {today} (Asia/Amman). Only report events that start today or later.
- Report only what the page or poster states. Never guess dates, prices or places. If the year is missing, use the next occurrence after today and lower confidence.
- A news article describing an event that already took place is NOT an announcement. Signing ceremonies, official visits, MoUs, rankings and awards are not events.
- Events outside Jordan are excluded unless they are online and organized by a Jordanian body.
- is_professional = false for: sports matches, tournaments, races and marathons; concerts, festivals, cultural or poetry evenings, "nights", film screenings, comedy;
  national, religious or seasonal celebrations (Ramadan evenings, Eid, Independence Day); graduation ceremonies; trips, tours, bazaars, sales, charity drives;
  general-public family or entertainment events. Sport counts only as a field of study (sports science/medicine conference or workshop).
- 'free' only if the text says so (free, مجاني, No admission charge). 'paid' only if a fee is stated.
- organizer_type: government = ministries, public agencies and authorities; academic = universities and their clubs/student branches; private = companies; nonprofit = NGOs/foundations/international agencies; community = volunteer groups like GDG, IEEE sections, meetups.
- fields = the majors the event is for (1 to 3, most relevant first): tech = IT/software/programming; ai = AI and data science; cyber = cybersecurity;
  bit = business IT, management information systems, ERP, digital transformation, business analytics;
  business = entrepreneurship/startups/management; finance = finance/banking/accounting/fintech; marketing = marketing/sales/e-commerce;
  design = UI/UX, graphic, architecture; engineering = all engineering branches and robotics; energy = energy, environment, water, sustainability;
  medicine = medicine, dentistry, clinical/CME events for doctors; pharmacy = pharmacy and pharmaceutical; health = nursing, public health, nutrition, physiotherapy, labs;
  science = basic sciences and research; law = law; media = journalism/media/content; education = teaching and education;
  languages = languages, translation, linguistics; social = psychology, sociology, political science, humanities; agriculture = agriculture, food, veterinary; sports = sports science only; other = none of these (then the event is not for Sharik).
- confidence: below 0.6 if anything important is unclear."""

EMPTY = {"is_announcement": False, "events": []}


class RateLimited(Exception):
    pass


class GeminiProvider:
    """Google Gemini through its REST API, free tier. Returns JSON only."""

    name = "gemini"
    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def __init__(self, key: str, http: httpx.Client | None = None):
        self.key = key
        self.http = http or httpx.Client(timeout=60)
        self._last = 0.0

    def _image_part(self, url: str) -> dict | None:
        try:
            r = self.http.get(url, follow_redirects=True, timeout=20)
        except httpx.HTTPError:
            return None
        mime = r.headers.get("content-type", "").split(";")[0]
        if r.status_code != 200 or not mime.startswith("image/") or len(r.content) > 4_000_000:
            return None
        return {"inline_data": {"mime_type": mime, "data": base64.b64encode(r.content).decode()}}

    def complete(self, system: str, user_text: str, image: str | None) -> dict:
        wait = GEMINI_MIN_INTERVAL - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        parts: list[dict] = []
        if image and image.startswith("http"):
            img = self._image_part(image)
            if img:
                parts.append(img)
        parts.append({"text": user_text + "\n\nReply with JSON only, matching this JSON Schema:\n" + json.dumps(EVENT_SCHEMA, ensure_ascii=False)})
        body = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
        }
        self._last = time.monotonic()
        r = self.http.post(self.URL.format(model=GEMINI_MODEL), params={"key": self.key}, json=body)
        if r.status_code == 429:
            raise RateLimited(r.text[:200])
        r.raise_for_status()
        data = r.json()
        text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
        return parse_json(text)


class AnthropicProvider:
    """Anthropic Claude (paid). Uses a forced tool call for strict JSON."""

    name = "anthropic"

    def __init__(self, key: str):
        import anthropic

        self.client = anthropic.Anthropic(api_key=key)

    def complete(self, system: str, user_text: str, image: str | None) -> dict:
        content: list[dict] = []
        if image and image.startswith("http"):
            content.append({"type": "image", "source": {"type": "url", "url": image}})
        content.append({"type": "text", "text": user_text})
        msg = self.client.messages.create(
            model=ANTHROPIC_MODEL,
            max_tokens=1500,
            system=system,
            tools=[{"name": "report_events", "description": "Report upcoming events announced on the page.", "input_schema": EVENT_SCHEMA}],
            tool_choice={"type": "tool", "name": "report_events"},
            messages=[{"role": "user", "content": content}],
        )
        for block in msg.content:
            if getattr(block, "type", "") == "tool_use":
                return block.input if isinstance(block.input, dict) else json.loads(block.input)
        return dict(EMPTY)


def parse_json(text: str) -> dict:
    """Parse the model's JSON, tolerating ```json fences. Anything malformed becomes an empty result."""
    text = re.sub(r"^\s*```(?:json)?|```\s*$", "", text.strip())
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return dict(EMPTY)
    if not isinstance(data, dict):
        return dict(EMPTY)
    events = data.get("events") if isinstance(data.get("events"), list) else []
    return {"is_announcement": bool(data.get("is_announcement")), "events": [e for e in events if isinstance(e, dict) and e.get("title")]}


class Extractor:
    def __init__(self, provider=None):
        if provider is None:
            if os.environ.get("GEMINI_API_KEY"):
                provider = GeminiProvider(os.environ["GEMINI_API_KEY"])
            elif os.environ.get("ANTHROPIC_API_KEY"):
                provider = AnthropicProvider(os.environ["ANTHROPIC_API_KEY"])
        self.provider = provider
        self.calls = 0
        self.stopped = False  # set when the free quota runs out; the rest waits for the next run

    @property
    def enabled(self) -> bool:
        return self.provider is not None and not self.stopped and self.calls < MAX_CALLS_PER_RUN

    def extract(self, *, url: str, title: str, text: str, image: str | None, today: str, hint: str | None = None) -> dict:
        """-> {"is_announcement": bool, "events": [...]}. Raises nothing; failures return an empty result."""
        if not self.enabled:
            return dict(EMPTY, skipped=True)
        body = f"URL: {url}\nPage title: {title}\n"
        if hint:
            body += f"Known facts from structured data (trust these): {hint}\n"
        body += f"\nPage text:\n{text[:5000]}"
        self.calls += 1
        try:
            return self.provider.complete(SYSTEM.format(today=today), body, image)
        except RateLimited as e:
            log.warning("AI free quota reached, continuing without AI this run: %s", e)
            self.stopped = True
            return dict(EMPTY, skipped=True)
        except Exception as e:  # network, bad image, model error...
            log.warning("AI extraction failed for %s: %s", url, e)
            return dict(EMPTY, skipped=True)
