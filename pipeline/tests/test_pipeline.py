import json

from conftest import NOW, FakeExtractor, FakeFetcher, write_sources

from sharik.normalize import detect_city, normalize_price
from sharik.pipeline import Pipeline
from sharik.publish import publish

ICAL = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:1
SUMMARY:Flutter Forward Amman
DTSTART:20261220T150000Z
DTEND:20261220T180000Z
LOCATION:Zain Innovation Campus (ZINC)\\, KHBP\\, Amman
URL:https://www.meetup.com/gdg-amman/events/1/
DESCRIPTION:Free community meetup about Flutter and Firebase.
END:VEVENT
BEGIN:VEVENT
UID:2
SUMMARY:Old Kotlin Night
DTSTART:20261101T150000Z
DTEND:20261101T180000Z
LOCATION:Amman
URL:https://www.meetup.com/gdg-amman/events/2/
END:VEVENT
BEGIN:VEVENT
UID:3
SUMMARY:Cloud Study Jam
DTSTART:20261222T150000Z
LOCATION:Irbid
STATUS:CANCELLED
URL:https://www.meetup.com/gdg-amman/events/3/
END:VEVENT
END:VCALENDAR"""

LIST = """<html><body>
<a href="/events/details/devfest-amman-2026/">DevFest</a>
<a href="/events/details/ai-hackathon/">AI Hackathon</a>
<a href="/about">About</a></body></html>"""

DEVFEST = """<html><head><meta property="og:title" content="DevFest Amman 2026">
<meta name="meta-event:start_time" content="2026-12-19T09:00:00+03:00">
<meta name="meta-event:end_time" content="2026-12-19T17:00:00+03:00"></head>
<body><main>DevFest Amman 2026 at The University of Jordan. Free entry. Talks on AI, Cloud and Mobile.</main></body></html>"""

HACKATHON = """<html><head><meta property="og:title" content="AI Hackathon"><meta property="og:image" content="https://img/poster.jpg"></head>
<body><main>Poster only. Register now!</main></body></html>"""

EVENTBRITE = """<html><head><script type="application/ld+json">
{"@context":"https://schema.org","@type":"BusinessEvent","name":"DevFest Amman 2026","startDate":"2026-12-19T09:00:00+03:00","endDate":"2026-12-19T17:00:00+03:00",
"location":{"@type":"Place","name":"University of Jordan","address":{"addressLocality":"Amman","addressCountry":"JO"}},
"organizer":{"@type":"Organization","name":"GDG Amman"},"offers":{"@type":"Offer","price":"0"},"url":"https://www.eventbrite.com/e/devfest-123"}
</script></head><body>DevFest</body></html>"""

NEWS = "<html><head><meta property='og:title' content='Minister attends forum'></head><body><main>The minister attended the forum yesterday.</main></body></html>"

AI = {
    "https://gdg.community.dev/events/details/devfest-amman-2026/": {
        "is_announcement": True,
        "events": [{"title": "DevFest Amman 2026", "summary_ar": "مؤتمر مطورين سنوي.", "start_date": "2026-12-20", "online": False, "city": "Amman", "venue": "University of Jordan",
                    "organizer": "GDG Amman", "organizer_type": "community", "price": "free", "event_type": "conference", "fields": ["tech", "ai"], "status": "scheduled", "evidence": "Dec 19 2026", "confidence": 0.9}],
    },
    "https://gdg.community.dev/events/details/ai-hackathon/": {
        "is_announcement": True,
        "events": [{"title": "AI Hackathon", "summary_ar": "هاكاثون ذكاء اصطناعي.", "start_date": "2027-01-15", "start_time": "09:00", "online": False, "city": "Zarqa",
                    "organizer": "Hashemite University", "organizer_type": "academic", "price": "unknown", "event_type": "hackathon", "fields": ["ai"], "status": "scheduled",
                    "evidence": "15/1/2027", "confidence": 0.82, "registration_deadline": "2027-01-05"}],
    },
    "https://modee.gov.jo/EN/NewsDetails/forum": {"is_announcement": False, "events": []},
    "https://modee.gov.jo/EN/NewsDetails/maybe": {
        "is_announcement": True,
        "events": [{"title": "Digital Forum", "summary_ar": "منتدى", "start_date": "2027-02-01", "online": False, "city": None, "organizer": None, "organizer_type": "government",
                    "price": "unknown", "event_type": "conference", "fields": [], "status": "scheduled", "evidence": "February", "confidence": 0.5}],
    },
}

SOURCES = [
    {"id": "meetup", "name": "Meetup", "kind": "ical", "url": "https://www.meetup.com/gdg-amman/events/ical/", "organizer": "GDG Amman", "organizer_type": "community", "default_city": "amman"},
    {"id": "gdg", "name": "GDG", "kind": "html", "url": "https://gdg.community.dev/gdg-amman/", "link_pattern": "gdg\\.community\\.dev/events/details/", "organizer": "GDG Amman"},
    {"id": "eb", "name": "Eventbrite", "kind": "page", "url": "https://www.eventbrite.com/e/devfest-123"},
    {"id": "modee", "name": "MoDEE", "kind": "html", "url": "https://modee.gov.jo/EN/Modules/News", "link_pattern": "NewsDetails/", "organizer": "Ministry of Digital Economy and Entrepreneurship"},
    {"id": "broken", "name": "Broken", "kind": "html", "url": "https://down.example/", "link_pattern": "x"},
]


def pages():
    return {
        "https://www.meetup.com/gdg-amman/events/ical/": (200, ICAL),
        "https://gdg.community.dev/gdg-amman/": (200, LIST),
        "https://gdg.community.dev/events/details/devfest-amman-2026/": (200, DEVFEST),
        "https://gdg.community.dev/events/details/ai-hackathon/": (200, HACKATHON),
        "https://www.eventbrite.com/e/devfest-123": (200, EVENTBRITE),
        "https://modee.gov.jo/EN/Modules/News": (200, '<a href="/EN/NewsDetails/forum">a</a><a href="/EN/NewsDetails/maybe">b</a>'),
        "https://modee.gov.jo/EN/NewsDetails/forum": (200, NEWS),
        "https://modee.gov.jo/EN/NewsDetails/maybe": (200, "<html><body><main>Digital forum coming in February</main></body></html>"),
        "https://down.example/": (500, ""),
    }


def run(root, fetch_pages=None, ai=None):
    write_sources(root, SOURCES)
    p = Pipeline(root, fetcher=FakeFetcher(fetch_pages or pages()), extractor=ai or FakeExtractor(AI), now=NOW)
    p.run()
    return p


def by_title(p):
    return {e.title: e for e in p.events.values()}


def test_full_run(root):
    p = run(root)
    ev = by_title(p)

    # iCal: upcoming kept, cancelled kept with status, past marked past
    assert ev["Flutter Forward Amman"].status == "upcoming"
    assert ev["Flutter Forward Amman"].city == "amman"
    assert ev["Flutter Forward Amman"].price == "free"
    assert ev["Flutter Forward Amman"].start == "2026-12-20T18:00:00+03:00"
    assert ev["Cloud Study Jam"].status == "cancelled" and ev["Cloud Study Jam"].city == "irbid"
    assert ev["Old Kotlin Night"].status == "past"

    # DevFest: page meta (structured date 19th) beats AI-read date (20th), and Eventbrite JSON-LD is merged into the same event
    devfest = ev["DevFest Amman 2026"]
    assert devfest.start.startswith("2026-12-19T09:00")
    assert len(devfest.sources) == 2
    assert devfest.price == "free"
    assert devfest.event_type == "conference"
    assert devfest.organizer == "GDG Amman" and devfest.organizer_type == "community" and not devfest.is_government

    # AI-only poster event: accepted, normalized
    hack = ev["AI Hackathon"]
    assert hack.city == "zarqa" and hack.event_type == "hackathon"
    assert hack.organizer == "الجامعة الهاشمية" and hack.is_government  # public university
    assert hack.registration_deadline.startswith("2027-01-05")
    assert set(hack.fields) >= {"ai", "tech"}

    # Past news is ignored; low-confidence event without city is held, not published
    assert "Digital Forum" not in ev
    held = {h["title"]: h["reason"] for h in p.stats.held}
    assert held["Digital Forum"] in ("low confidence 0.50", "no location in Jordan")

    # A failing source is reported, not fatal
    assert p.stats.sources_failed == ["broken"]
    assert p.state["sources"]["broken"]["ok"] is False


def test_second_run_uses_cache_and_lifecycle(root):
    p1 = run(root)
    ai = FakeExtractor(AI)
    pg = pages()
    # AI Hackathon page disappears (404), list no longer links it
    pg["https://gdg.community.dev/gdg-amman/"] = (200, LIST.replace('<a href="/events/details/ai-hackathon/">AI Hackathon</a>', ""))
    del pg["https://gdg.community.dev/events/details/ai-hackathon/"]
    p2 = run(root, pg, ai)
    assert ai.calls == 0, "unchanged pages must not be sent to the AI again"
    hack = by_title(p2)["AI Hackathon"]
    assert hack.misses == 1 and hack.status == "upcoming"
    p3 = run(root, pg, FakeExtractor(AI))
    assert by_title(p3)["AI Hackathon"].status == "needs_check"
    # it comes back -> visible again
    p4 = run(root, pages(), FakeExtractor(AI))
    assert by_title(p4)["AI Hackathon"].status == "upcoming"


def test_publish(root):
    p = run(root)
    meta = publish(p, root / "out", "https://example.org/")
    data = json.loads((root / "out" / "events.json").read_text(encoding="utf-8"))
    titles = {e["title"] for e in data["events"]}
    assert {"Flutter Forward Amman", "DevFest Amman 2026", "AI Hackathon", "Cloud Study Jam", "Old Kotlin Night"} <= titles
    assert data["meta"]["refresh_hours"] == 6
    assert meta["counts"]["upcoming"] == 4 and meta["counts"]["archive"] == 1
    ics = (root / "out" / "feeds" / "all.ics").read_text()
    assert "DevFest Amman 2026" in ics and "Old Kotlin Night" not in ics
    assert "AI Hackathon" in (root / "out" / "feeds" / "ai.ics").read_text()


def test_no_ai_means_structured_only(root):
    write_sources(root, SOURCES)

    class Off(FakeExtractor):
        @property
        def enabled(self):
            return False

    p = Pipeline(root, fetcher=FakeFetcher(pages()), extractor=Off({}), now=NOW)
    p.run()
    titles = set(by_title(p))
    assert "DevFest Amman 2026" in titles  # from Eventbrite JSON-LD
    assert "AI Hackathon" not in titles   # poster-only page needs AI, so nothing is guessed


def test_normalizers():
    assert detect_city("Zain Innovation Campus, KHBP") == "amman"
    assert detect_city("قاعة المؤتمرات - الجامعة الهاشمية") == "zarqa"
    assert detect_city("Live on YouTube") == "online"
    assert detect_city("Dubai World Trade Centre") is None
    assert normalize_price(None, "الدخول مجاني") == "free"
    assert normalize_price(None, "Tickets 15 JOD") == "paid"
    assert normalize_price(None, "Join us") == "unknown"


def test_club_pages_keep_club_as_organizer_and_titles_are_unescaped(root):
    page = """<html><head><script type="application/ld+json">
{"@type":"Event","name":"Career Fair &amp;amp; Anniversary","startDate":"2027-01-10T10:00:00+03:00",
"location":{"@type":"Place","name":"Campus","address":"Amman"},"organizer":{"name":"Google Developer Groups"}}</script></head><body></body></html>"""
    write_sources(root, [{"id": "club", "name": "Club", "kind": "page", "url": "https://gdg.example/e/1", "organizer": "GDG Amman", "organizer_type": "community"}])
    p = Pipeline(root, fetcher=FakeFetcher({"https://gdg.example/e/1": (200, page)}), extractor=FakeExtractor({}), now=NOW)
    p.run()
    ev = next(iter(p.events.values()))
    assert ev.title == "Career Fair & Anniversary"
    assert ev.organizer == "GDG Amman" and ev.organizer_type == "community"


def test_pages_needing_ai_are_retried_once_ai_is_available(root):
    """With no AI, poster-only pages are not cached, so adding a free key later picks them up."""
    write_sources(root, SOURCES)

    class Off(FakeExtractor):
        @property
        def enabled(self):
            return False

    Pipeline(root, fetcher=FakeFetcher(pages()), extractor=Off({}), now=NOW).run()
    p = Pipeline(root, fetcher=FakeFetcher(pages()), extractor=FakeExtractor(AI), now=NOW)
    p.run()
    assert "AI Hackathon" in by_title(p)


def test_gemini_provider_parses_json(monkeypatch):
    import httpx

    from sharik.ai import Extractor, GeminiProvider

    reply = {"candidates": [{"content": {"parts": [{"text": '```json\n{"is_announcement": true, "events": [{"title": "X Hackathon", "start_date": "2027-01-01"}]}\n```'}]}}]}

    def handler(request):
        assert request.url.params["key"] == "free-key"
        return httpx.Response(200, json=reply)

    monkeypatch.setattr("sharik.ai.GEMINI_MIN_INTERVAL", 0)
    ex = Extractor(GeminiProvider("free-key", httpx.Client(transport=httpx.MockTransport(handler))))
    out = ex.extract(url="u", title="t", text="x", image=None, today="2026-12-09")
    assert out["is_announcement"] and out["events"][0]["title"] == "X Hackathon"


def test_gemini_quota_stops_ai_for_the_run(monkeypatch):
    import httpx

    from sharik.ai import Extractor, GeminiProvider

    monkeypatch.setattr("sharik.ai.GEMINI_MIN_INTERVAL", 0)
    ex = Extractor(GeminiProvider("k", httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(429, text="quota")))))
    assert ex.extract(url="u", title="t", text="x", image=None, today="2026-12-09").get("skipped")
    assert not ex.enabled
