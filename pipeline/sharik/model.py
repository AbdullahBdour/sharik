"""Event record shared by every stage of the pipeline."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime

# Event types shown as filters on the site. Sharik lists professional events only (see normalize.professional_check).
EVENT_TYPES = ["hackathon", "conference", "workshop", "bootcamp", "competition", "career_fair", "webinar", "meetup", "exhibition", "other"]

# Fields of study / majors. Every published event must belong to at least one (not "other").
FIELDS = [
    "tech", "ai", "cyber", "bit", "business", "finance", "marketing", "design", "engineering",
    "energy", "medicine", "pharmacy", "health", "science", "law", "media", "education",
    "languages", "social", "agriculture", "sports", "other",
]


@dataclass
class Event:
    id: str = ""
    title: str = ""
    description: str = ""
    start: str = ""                    # ISO 8601 with offset, Asia/Amman
    end: str | None = None
    all_day: bool = False
    city: str | None = None            # canonical key, e.g. "amman", or "online"
    venue: str | None = None
    online: bool = False
    organizer: str | None = None       # canonical display name
    organizer_type: str = "other"      # government | academic | private | nonprofit | community | other
    is_government: bool = False
    university: str | None = None      # canonical key (normalize.UNIVERSITIES) when held at or by a university
    price: str = "unknown"             # free | paid | unknown
    event_type: str = "other"
    fields: list[str] = field(default_factory=list)
    registration_url: str | None = None
    registration_deadline: str | None = None
    url: str = ""                      # canonical page for the event
    image: str | None = None
    language: str | None = None
    sources: list[dict] = field(default_factory=list)  # [{id, name, url}]
    status: str = "upcoming"           # upcoming | past | cancelled | postponed | needs_check | removed
    confidence: float = 1.0
    method: str = "structured"         # structured | ai
    first_seen: str = ""
    last_seen: str = ""
    last_checked: str = ""
    misses: int = 0                    # consecutive runs where the source no longer listed it

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "Event":
        known = {k: v for k, v in d.items() if k in cls.__dataclass_fields__}
        return cls(**known)

    @property
    def start_dt(self) -> datetime:
        return datetime.fromisoformat(self.start)

    @property
    def end_dt(self) -> datetime:
        return datetime.fromisoformat(self.end) if self.end else self.start_dt
