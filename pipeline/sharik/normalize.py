"""Turn the many spellings found in the wild into canonical values: cities, organizers, prices, types, fields."""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, time
from zoneinfo import ZoneInfo

from dateutil import parser as dateparser

AMMAN = ZoneInfo("Asia/Amman")

# Canonical city key -> (Arabic label, English label, spellings to match)
CITIES: dict[str, tuple[str, str, list[str]]] = {
    "amman": ("عمّان", "Amman", ["amman", "عمان", "عمّان", "khbp", "king hussein business park", "abdali", "العبدلي", "الجبيهة", "jubeiha", "shmeisani", "الشميساني", "sweifieh", "الصويفية", "khalda", "خلدا", "dabouq", "دابوق", "tla al ali", "تلاع العلي"]),
    "zarqa": ("الزرقاء", "Zarqa", ["zarqa", "zarqaa", "الزرقاء", "الزرقا", "hashemite university", "الجامعة الهاشمية"]),
    "irbid": ("إربد", "Irbid", ["irbid", "اربد", "إربد", "yarmouk university", "جامعة اليرموك", "just", "jordan university of science"]),
    "aqaba": ("العقبة", "Aqaba", ["aqaba", "العقبة", "aseza"]),
    "salt": ("السلط", "Salt", ["salt", "as-salt", "السلط", "al-balqa", "البلقاء"]),
    "madaba": ("مادبا", "Madaba", ["madaba", "مادبا", "مأدبا"]),
    "karak": ("الكرك", "Karak", ["karak", "الكرك", "mutah", "مؤتة"]),
    "mafraq": ("المفرق", "Mafraq", ["mafraq", "المفرق", "al al-bayt", "آل البيت"]),
    "jerash": ("جرش", "Jerash", ["jerash", "جرش"]),
    "ajloun": ("عجلون", "Ajloun", ["ajloun", "ajlun", "عجلون"]),
    "maan": ("معان", "Ma'an", ["ma'an", "maan", "معان", "al-hussein bin talal", "الحسين بن طلال"]),
    "tafilah": ("الطفيلة", "Tafilah", ["tafilah", "tafila", "الطفيلة"]),
    "dead_sea": ("البحر الميت", "Dead Sea", ["dead sea", "البحر الميت"]),
}
ONLINE_WORDS = ["online", "virtual", "zoom", "teams", "youtube", "webinar", "أونلاين", "اونلاين", "عن بعد", "عن بُعد", "افتراضي", "إلكتروني"]


def fold(text: str) -> str:
    """Lower-case, strip Arabic diacritics/tatweel and unify common letter variants, for matching."""
    t = unicodedata.normalize("NFKC", text or "").casefold()
    t = re.sub(r"[ً-ْٰـ]", "", t)
    t = re.sub("[إأآٱ]", "ا", t).replace("ى", "ي").replace("ة", "ه")
    return re.sub(r"\s+", " ", t).strip()


def detect_city(*texts: str | None) -> str | None:
    """Return a canonical city key from free text (venue, address, title), 'online', or None."""
    blob = fold(" ".join(t for t in texts if t))
    if not blob:
        return None
    for key, (_, _, spellings) in CITIES.items():
        for s in spellings:
            s = fold(s)
            if re.search(r"(?<![\w])" + re.escape(s) + r"(?![\w])", blob):
                return key
    if any(fold(w) in blob for w in ONLINE_WORDS):
        return "online"
    return None


def normalize_city(value: str | None) -> str | None:
    if not value:
        return None
    if value in CITIES or value == "online":
        return value
    return detect_city(value)


# ---------------- organizers ----------------

class OrgRegistry:
    """Known organizations with their type. Unknown ones are classified by web domain and name keywords."""

    def __init__(self, orgs: list[dict]):
        self.orgs = orgs
        self._index: list[tuple[str, dict]] = []
        for o in orgs:
            for alias in [o["name"], *o.get("aliases", [])]:
                self._index.append((fold(alias), o))
        self._index.sort(key=lambda x: -len(x[0]))  # longest alias first

    def match(self, *texts: str | None) -> dict | None:
        blob = fold(" ".join(t for t in texts if t))
        for alias, org in self._index:
            if alias and re.search(r"(?<![\w])" + re.escape(alias) + r"(?![\w])", blob):
                return org
        return None

    def classify(self, name: str | None, url: str | None = None, hint_type: str | None = None) -> tuple[str | None, str, bool]:
        """-> (display name, organizer_type, is_government)."""
        org = self.match(name)
        if org:
            return org["name"], org["type"], bool(org.get("government", org["type"] == "government"))
        host = re.sub(r"^https?://", "", url or "").split("/")[0].lower()
        f = fold(name or "")
        if host.endswith(".gov.jo") or re.search(r"وزاره|ministry|هيئه|authority|مديريه|directorate|سلطه|commission", f):
            return name, "government", True
        if host.endswith(".edu.jo") or re.search(r"جامعه|university|كليه|college|ieee .*student branch|gdg on campus", f):
            return name, "academic", False
        if hint_type in {"government", "academic", "private", "nonprofit", "community"}:
            return name, hint_type, hint_type == "government"
        return name, "other", False


# ---------------- price, type, fields ----------------

def normalize_price(value: str | None, *texts: str | None) -> str:
    v = fold(value or "")
    if v in {"free", "paid"}:
        return v
    blob = fold(" ".join(t for t in [value, *texts] if t))
    if re.search(r"\bfree\b|no admission charge|مجان|مجاني|بدون رسوم|الدخول مجاني|free of charge", blob):
        return "free"
    if re.search(r"\b(jod|jd|usd|\$|ticket price|fee)\b|دينار|رسوم الاشتراك|سعر التذكره", blob):
        return "paid"
    return "unknown"


TYPE_WORDS = {
    "hackathon": ["hackathon", "هاكاثون", "هاكثون", "buildathon", "ideathon", "datathon", "هاكاثون"],
    "competition": ["competition", "challenge", "contest", "مسابقه", "تحدي", "منافسه", "olympiad"],
    "bootcamp": ["bootcamp", "boot camp", "معسكر"],
    "conference": ["conference", "summit", "forum", "congress", "devfest", "مؤتمر", "قمه", "منتدى", "ملتقى", "tedx"],
    "workshop": ["workshop", "training", "course", "ورشه", "ورشة", "دوره", "تدريب"],
    "webinar": ["webinar", "ندوه الكترونيه", "ويبينار", "live on youtube"],
    "exhibition": ["exhibition", "expo", "fair", "معرض", "يوم وظيفي", "job fair"],
    "meetup": ["meetup", "meet-up", "mixer", "networking", "watch party", "لقاء", "تواصل", "talk", "panel", "جلسه حواريه"],
}


def detect_type(value: str | None, *texts: str | None) -> str:
    if value in TYPE_WORDS or value == "other":
        if value != "other":
            return value
    blob = fold(" ".join(t for t in [value, *texts] if t))
    for kind, words in TYPE_WORDS.items():
        if any(fold(w) in blob for w in words):
            return kind
    return "other"


FIELD_WORDS = {
    "ai": ["artificial intelligence", "machine learning", "deep learning", "genai", "llm", "gemini", " ai ", "ai-", "ذكاء اصطناعي", "الذكاء الاصطناعي", "تعلم الاله", "data science", "علم البيانات"],
    "cyber": ["cyber", "security", "ctf", "أمن سيبراني", "الامن السيبراني", "امن المعلومات"],
    "tech": ["software", "developer", "coding", "programming", "web", "mobile", "cloud", "devops", "flutter", "firebase", "tech", "ict", "it ", "برمجه", "تكنولوجيا", "تقنيه", "مطور", "رقمي", "digital"],
    "business": ["startup", "entrepreneur", "investor", "fintech", "business", "ريادة", "رياده", "ريادي", "مستثمر", "اعمال", "شركات ناشئه"],
    "marketing": ["marketing", "brand", "social media", "seo", "تسويق", "علامه تجاريه"],
    "design": ["design", "ux", "ui ", "figma", "تصميم"],
    "engineering": ["engineering", "engineer", "هندسه", "مهندس", "robotics", "روبوت", "drone"],
    "health": ["health", "medical", "pharma", "صحه", "طبي", "صيدله"],
    "media": ["media", "journalism", "film", "اعلام", "صحافه"],
    "education": ["education", "teacher", "تعليم", "معلم"],
}


def detect_fields(values: list[str] | None, *texts: str | None) -> list[str]:
    from .model import FIELDS

    out = [v for v in (values or []) if v in FIELDS and v != "other"]
    blob = " " + fold(" ".join(t for t in texts if t)) + " "
    for f, words in FIELD_WORDS.items():
        if f not in out and any(fold(w) in blob for w in words):
            out.append(f)
    if "ai" in out and "tech" not in out:
        out.append("tech")
    return out or ["other"]


# ---------------- dates ----------------

def to_amman_iso(value, default_time: time | None = None) -> tuple[str | None, bool]:
    """Parse a date/datetime (str, date, datetime) into ISO 8601 in Asia/Amman. -> (iso, all_day)."""
    if value is None or value == "":
        return None, False
    all_day = False
    if isinstance(value, str):
        try:
            value = dateparser.isoparse(value)
        except (ValueError, OverflowError):
            try:
                value = dateparser.parse(value, dayfirst=True)
            except (ValueError, OverflowError):
                return None, False
    if not isinstance(value, datetime):  # a plain date
        value = datetime.combine(value, default_time or time(0, 0))
        all_day = default_time is None
    if value.tzinfo is None:
        value = value.replace(tzinfo=AMMAN)
    return value.astimezone(AMMAN).isoformat(), all_day


def now_amman() -> datetime:
    return datetime.now(AMMAN)
