"""Turn the many spellings found in the wild into canonical values: cities, organizers, prices, types, fields."""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, time
from functools import lru_cache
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


# ---------------- untrusted text and links ----------------
_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]")


def safe_url(value) -> str | None:
    """Only absolute http(s) links are kept. javascript:, data:, vbscript:, file: and anything malformed become None."""
    if not isinstance(value, str):
        return None
    v = value.strip()
    if len(v) > 2000 or _CTRL.search(v) or any(c.isspace() for c in v):
        return None
    from urllib.parse import urlsplit

    try:
        parts = urlsplit(v)
    except ValueError:
        return None
    return v if parts.scheme in ("http", "https") and parts.netloc else None


def clean_text(value, limit: int) -> str:
    """Drop control and direction-override characters (used to disguise text) and cap the length."""
    return _CTRL.sub("", str(value or "")).strip()[:limit]


# ---------------- universities ----------------
# key -> spellings (English and Arabic) that identify the university in an organizer, venue or title.
UNIVERSITIES: dict[str, list[str]] = {
    "uj": ["University of Jordan", "الجامعة الأردنية", "UJIEC"],
    "yu": ["Yarmouk University", "جامعة اليرموك"],
    "just": ["Jordan University of Science and Technology", "Jordan University of Science & Technology", "جامعة العلوم والتكنولوجيا"],
    "hu": ["Hashemite University", "الجامعة الهاشمية"],
    "aabu": ["Al al-Bayt University", "Al al Bayt University", "Al-Bayt University", "جامعة آل البيت"],
    "mutah": ["Mutah University", "Mu'tah University", "جامعة مؤتة"],
    "bau": ["Al-Balqa Applied University", "Al-Balqa' Applied University", "Balqa Applied University", "جامعة البلقاء التطبيقية", "BAU"],
    "ahu": ["Al-Hussein Bin Talal University", "جامعة الحسين بن طلال"],
    "ttu": ["Tafila Technical University", "جامعة الطفيلة التقنية"],
    "gju": ["German Jordanian University", "German-Jordanian University", "الجامعة الألمانية الأردنية", "GJU"],
    "wise": ["World Islamic Sciences and Education University", "جامعة العلوم الإسلامية العالمية"],
    "psut": ["Princess Sumaya University for Technology", "جامعة الأميرة سمية للتكنولوجيا", "PSUT"],
    "htu": ["Al Hussein Technical University", "Al-Hussein Technical University", "جامعة الحسين التقنية", "HTU"],
    "asu": ["Applied Science Private University", "Applied Science University", "جامعة العلوم التطبيقية"],
    "ammanu": ["Al-Ahliyya Amman University", "Al Ahliyya Amman University", "جامعة عمان الأهلية"],
    "zuj": ["Al-Zaytoonah University", "Al Zaytoonah University", "جامعة الزيتونة"],
    "philadelphia": ["Philadelphia University", "جامعة فيلادلفيا"],
    "uop": ["University of Petra", "Petra University", "جامعة البترا"],
    "isra": ["Isra University", "جامعة الإسراء"],
    "meu": ["Middle East University", "جامعة الشرق الأوسط"],
    "zu": ["Zarqa University", "جامعة الزرقاء"],
    "inu": ["Irbid National University", "جامعة إربد الأهلية"],
    "jpu": ["Jerash University", "جامعة جرش"],
    "aau": ["Amman Arab University", "جامعة عمان العربية"],
    "jadara": ["Jadara University", "جامعة جدارا"],
    "anu": ["Ajloun National University", "جامعة عجلون الوطنية"],
    "aum": ["American University of Madaba", "الجامعة الأمريكية في مادبا"],
    "aut": ["Aqaba University of Technology", "جامعة العقبة للتكنولوجيا"],
    "aou": ["Arab Open University", "الجامعة العربية المفتوحة"],
    "ltuc": ["Luminus Technical University College", "Luminus", "لومينوس"],
}


def detect_university(*texts: str | None) -> str | None:
    """Canonical university key from an organizer, venue or title, or None."""
    blob = fold(" ".join(t for t in texts if t))
    if not blob:
        return None
    best = None
    for key, names in UNIVERSITIES.items():
        for n in names:
            fn = fold(n)
            if re.search(r"(?<![\w])" + re.escape(fn) + r"(?![\w])", blob):
                if best is None or len(fn) > best[1]:  # longest name wins ("University of Petra" over "Petra")
                    best = (key, len(fn))
    return best[0] if best else None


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


# ---------------- keyword matching ----------------
_AR = re.compile(r"[\u0600-\u06FF]")
_AR_PREFIX = r"(?:و|ف)?(?:ال|بال|لل|ب|ل|ك)?"


@lru_cache(maxsize=4096)
def _word_rx(word: str, loose: bool) -> re.Pattern:
    """A keyword as a whole word. Arabic may carry a prefix (ال، بال، لل، و...); with loose, also a suffix (ه، ات، يه).
    Latin words of up to 4 letters must stand alone ("it" never matches "community"); with loose, longer ones may start a word
    ("technolog" in "technology")."""
    w = fold(word).strip()
    if _AR.search(w):
        suffix = r"(?:ه|ات|يه|ي|ها)?" if loose else ""
        return re.compile(r"(?<![\w])" + _AR_PREFIX + re.escape(w) + suffix + r"(?![\w])")
    if loose and len(w) > 4:
        return re.compile(r"(?<![\w])" + re.escape(w))
    return re.compile(r"(?<![\w])" + re.escape(w) + r"s?(?![\w])")


def has_word(blob: str, words, loose: bool = True) -> str | None:
    """First keyword of `words` found in an already folded `blob`, or None."""
    for w in words:
        if w.strip() and _word_rx(w, loose).search(blob):
            return w.strip()
    return None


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
    "hackathon": ["hackathon", "هاكاثون", "هاكثون", "buildathon", "ideathon", "datathon", "modelthon", "codeathon"],
    "career_fair": ["job fair", "career fair", "career day", "careers day", "employment day", "recruitment day", "يوم وظيفي", "معرض وظائف", "معرض التوظيف", "يوم التوظيف", "يوم مهني"],
    "competition": ["competition", "challenge", "contest", "olympiad", "pitch", "مسابقه", "تحدي", "منافسه", "اولمبياد"],
    "bootcamp": ["bootcamp", "boot camp", "معسكر"],
    "conference": ["conference", "summit", "forum", "congress", "symposium", "devfest", "مؤتمر", "قمه", "منتدى", "ملتقى", "tedx"],
    "workshop": ["workshop", "training", "course", "masterclass", "study jam", "ورشه", "ورشة", "دوره", "تدريب", "برنامج تدريبي"],
    "webinar": ["webinar", "ندوه الكترونيه", "ويبينار", "live on youtube"],
    "exhibition": ["exhibition", "expo", "fair", "معرض"],
    "meetup": ["meetup", "meet-up", "mixer", "networking", "tech talk", "talk", "panel", "lecture", "seminar", "info session", "لقاء", "محاضره", "ندوه", "جلسه حواريه", "تواصل"],
}


def detect_type(value: str | None, *texts: str | None) -> str:
    if value in TYPE_WORDS:
        return value
    blob = fold(" ".join(t for t in [value, *texts] if t))
    for kind, words in TYPE_WORDS.items():
        if has_word(blob, words):
            return kind
    return "other"


FIELD_WORDS = {
    "ai": ["artificial intelligence", "machine learning", "deep learning", "genai", "generative ai", "llm", "gemini", "ai", "data science", "data analysis", "data analytics", "big data", "ذكاء اصطناعي", "الذكاء الاصطناعي", "تعلم الاله", "علم البيانات", "تحليل البيانات"],
    "cyber": ["cyber", "security", "ctf", "ethical hacking", "أمن سيبراني", "الامن السيبراني", "امن المعلومات"],
    "tech": ["software", "developer", "devfest", "google i/o", "study jam", "coding", "programming", "kotlin", "python", "java", "javascript", "typescript", "react", "angular", "android", "ios",
             "swift", "linux", "git", "github", "api", "database", "sql", "docker", "kubernetes", "open source", "frontend", "backend", "full stack", "web", "mobile app", "cloud", "devops", "flutter", "firebase", "tech", "technolog", "website", "ict", "information technology", "iot", "embedded", "game dev", "gaming", "برمجه", "تكنولوجيا", "تقنيه", "تقنيات", "مطور", "مطورين", "رقمي", "digital", "تطبيقات"],
    "business": ["startup", "entrepreneur", "investor", "business", "management", "leadership", "sme", "رياده", "ريادي", "مستثمر", "اعمال", "شركات ناشئه", "اداره"],
    "finance": ["fintech", "finance", "financial", "banking", "accounting", "investment", "insurance", "تكنولوجيا ماليه", "مالي", "ماليه", "محاسبه", "بنوك", "مصرف", "استثمار", "تمويل"],
    "marketing": ["marketing", "brand", "social media", "seo", "sales", "e-commerce", "تسويق", "علامه تجاريه", "مبيعات", "تجاره الكترونيه"],
    "design": ["design", "ux", "ui", "figma", "architecture", "interior", "graphic", "تصميم", "عماره", "معماري", "جرافيك"],
    "engineering": ["engineering", "engineer", "robotics", "drone", "mechanical", "electrical", "civil", "hardware", "هندسه", "مهندس", "روبوت", "ميكانيك", "كهرباء", "مدني"],
    "energy": ["energy", "renewable", "solar", "environment", "sustainability", "climate", "water", "green", "circular economy", "طاقه", "بيئه", "استدامه", "مناخ", "مياه", "اقتصاد دائري"],
    "bit": ["business information technology", "business it", "information systems", "management information systems", "mis", "erp", "sap", "e-business", "digital transformation", "business analytics", "business intelligence", "power bi", "تكنولوجيا معلومات الاعمال", "نظم المعلومات", "نظم معلومات اداريه", "التحول الرقمي", "ذكاء الاعمال"],
    "medicine": ["medicine", "medical", "physician", "doctor", "surgery", "surgical", "clinical", "cardiology", "oncology", "pediatric", "radiology", "dentistry", "dental", "cme", "usmle", "طب", "طبي", "طبيه", "اطباء", "جراحه", "اسنان", "سرطان", "قلب"],
    "pharmacy": ["pharmacy", "pharmacist", "pharma", "pharmaceutical", "drug", "صيدله", "صيدلاني", "صيادله", "دواء", "ادويه"],
    "health": ["health", "nursing", "nurse", "public health", "nutrition", "physiotherapy", "physical therapy", "laboratory", "medical lab", "midwifery", "biomedical", "صحه", "صحي", "تمريض", "ممرض", "تغذيه", "علاج طبيعي", "مختبرات", "قباله"],
    "science": ["research", "science", "scientific", "physics", "chemistry", "biology", "mathematics", "space science", "astronomy", "بحث علمي", "علوم", "علمي", "فيزياء", "كيمياء", "احياء", "رياضيات", "فضاء"],
    "law": ["law", "legal", "lawyer", "قانون", "قانوني", "محاماه", "تشريع"],
    "media": ["media", "journalism", "film making", "filmmaking", "content creation", "podcast", "اعلام", "صحافه", "صناعه المحتوى"],
    "education": ["education", "teacher", "teaching", "edtech", "تعليم", "معلم", "تربوي"],
    "languages": ["translation", "translator", "interpreting", "linguistics", "english language", "french language", "german language", "language teaching", "tesol", "ielts", "toefl", "ترجمه", "مترجم", "لغويات", "اللغه الانجليزيه", "اللغه العربيه", "اللغه الفرنسيه", "لغات"],
    "social": ["psychology", "sociology", "social work", "political science", "international relations", "humanities", "history", "philosophy", "anthropology", "علم النفس", "علم الاجتماع", "خدمه اجتماعيه", "علوم سياسيه", "علاقات دوليه", "علوم انسانيه", "تاريخ", "فلسفه"],
    "agriculture": ["agriculture", "agricultural", "agritech", "agri-food", "food security", "food science", "veterinary", "farming", "زراعه", "زراعي", "زراعيه", "امن غذائي", "علوم الغذاء", "بيطري", "طب بيطري"],
    "sports": ["sports science", "sports medicine", "sport management", "sports management", "physical education", "علوم الرياضه", "الطب الرياضي", "الاداره الرياضيه", "التربيه الرياضيه"],
}


def detect_fields(values: list[str] | None, *texts: str | None) -> list[str]:
    from .model import FIELDS

    out = [v for v in (values or []) if v in FIELDS and v != "other"]
    blob = fold(" ".join(t for t in texts if t))
    for f, words in FIELD_WORDS.items():
        if f not in out and has_word(blob, words):
            out.append(f)
    if "ai" in out and "tech" not in out:
        out.append("tech")
    if "bit" in out and "tech" not in out:
        out.append("tech")
    return out or ["other"]


# ---------------- professional filter ----------------
# Sharik is for students and professionals: every event must teach, connect or challenge people in a field of study.
# Matches, concerts, festivals, "nights", ceremonies and celebrations are not listed, whoever organizes them.

NON_PROFESSIONAL_WORDS = [
    # sport as a game, not as a field of study
    "match", "vs", "league", "tournament", "championship", "football", "futsal", "basketball game", "marathon", "fun run",
    "مباراه", "مباريات", "دوري", "بطوله", "كره القدم", "كره السله", "ماراثون",
    # entertainment and culture nights
    "concert", "festival", "comedy", "stand up", "stand-up", "screening", "cinema", "movie", "dj",
    "حفل", "حفله", "مهرجان", "عرض فيلم", "سينما", "كوميدي",
    # seasonal, national and religious occasions
    "ramadan", "iftar", "suhoor", "eid", "christmas", "independence day", "flag day",
    "رمضان", "رمضانيه", "رمضانيات", "افطار", "سحور", "عيد", "يوم العلم", "الاستقلال", "المولد",
    # internal meetings of clubs and committees
    "meeting", "excom", "election", "general assembly", "اجتماع", "انتخابات", "هيئه عامه",
    # ceremonies, trips, sales, charity
    "graduation ceremony", "tour", "trip", "bazaar", "sale", "discount", "charity", "blood donation", "open day",
    "حفل تخريج", "تخريج", "جوله", "رحله", "بازار", "خصم", "خيري", "تبرع", "يوم مفتوح", "احتفال", "احتفاليه",
]

# Words that are fine when the title itself names a field ("Kotlin Night", "Startup Night", "أمسية ريادية"),
# and not otherwise ("Petra Night", "ليالي رمضان").
SOFT_WORDS = ["night", "nights", "party", "evening", "ليله", "ليالي", "امسيه", "سهره"]

# Event types that are professional by nature: a hackathon or conference stays even if its title mentions Ramadan.
STRONG_TYPES = {"hackathon", "conference", "workshop", "bootcamp", "webinar", "career_fair"}
# Sport only counts as a field of study (sports science, sports medicine): never a game, race or tournament.
SPORTS_TYPES = {"conference", "workshop", "bootcamp", "webinar"}


def non_professional_word(*texts: str | None) -> str | None:
    blob = fold(" ".join(t for t in texts if t))
    names_field = any(f != "sports" for f in detect_fields(None, *texts) if f != "other")
    return has_word(blob, NON_PROFESSIONAL_WORDS + ([] if names_field else SOFT_WORDS), loose=False)


def professional_check(title: str, description: str | None, event_type: str, fields: list[str], trusted: bool = False) -> str | None:
    """-> None if the event belongs on Sharik, else the reason it is held back.

    trusted: the source only ever lists professional events (a GDG chapter, IEEE, Startup Grind),
    so an event there may keep the generic type "other".
    """
    specific = [f for f in fields if f != "other"]
    if not specific and event_type != "career_fair":  # a general career fair is for every major
        return "not tied to a field of study"
    if specific == ["sports"] and event_type not in SPORTS_TYPES:
        return "sports event, not a professional one"
    hit = non_professional_word(title)
    if hit and event_type not in STRONG_TYPES:
        return f"not a professional event ({hit})"
    if event_type == "other" and not trusted:
        return "not a professional event type"
    return None


# Words that make a news headline worth one AI read (it may announce an upcoming event).
ANNOUNCE_WORDS = [
    "register", "registration", "apply", "call for", "invite", "invitation", "join us", "upcoming", "announce", "launch", "opens",
    "سجل", "التسجيل", "تسجيل", "قدم", "دعوه", "تدعو", "يدعو", "تعلن", "يعلن", "اطلاق", "تطلق", "يطلق", "انطلاق", "قريبا", "تنظم", "ينظم", "تستضيف", "يستضيف", "تعقد", "يعقد",
]
# Headlines that report the past or are not events at all: skipped without spending an AI call.
REPORT_WORDS = [
    "concluded", "concludes", "wraps up", "held", "hosted", "participated", "participates", "visit", "visits", "signs", "signed", "agreement", "memorandum",
    "mou", "wins", "won", "honors", "honours", "ranking", "ranks", "receives", "graduation", "appoint", "condolence",
    "اختتام", "اختتمت", "اختتم", "ختام", "عقدت", "عقد ", "نظمت", "نظم ", "شاركت", "شارك", "يشارك", "تشارك", "زياره", "يزور", "تزور", "توقيع", "توقع", "يوقع", "اتفاقيه",
    "مذكره", "تفاهم", "فوز", "يفوز", "تفوز", "تكريم", "يكرم", "تكرم", "تصنيف", "يستقبل", "تستقبل", "تخريج", "تعيين", "تعزيه", "نعي",
]


def title_looks_like_event(title: str | None) -> bool:
    """Cheap screen for news listings: is this headline worth an AI read?"""
    t = fold(title or "")
    if not t:
        return True  # no headline to judge: let the page decide
    if has_word(t, REPORT_WORDS) or non_professional_word(title):
        return False
    event_words = [w for ws in TYPE_WORDS.values() for w in ws]
    return bool(has_word(t, event_words) or has_word(t, ANNOUNCE_WORDS))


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
