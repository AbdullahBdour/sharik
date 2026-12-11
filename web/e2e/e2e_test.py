"""End-to-end and security tests for the Sharik website (real browser, real build).

Run:  cd web && npm run build && python3 e2e/e2e_test.py
Needs: pip install playwright && python -m playwright install chromium

It serves web/dist with a fixture data file that mixes normal events with hostile ones
(script tags, javascript: links, broken ids...), then checks every user flow on a phone and a desktop,
and fires XSS payloads through the data, the address bar and the hash. Any script that runs sets
window.__xss, and any alert() is caught: both must never happen.
"""

from __future__ import annotations

import asyncio
import functools
import http.server
import json
import shutil
import sys
import tempfile
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.async_api import Page, async_playwright

DIST = Path(__file__).resolve().parents[1] / "dist"
AMMAN = timezone(timedelta(hours=3))
NOW = datetime.now(AMMAN).replace(microsecond=0)
X = "window.__xss=1"  # what every payload tries to run
FAILS: list[str] = []
PASSES = 0


def iso(days: float, hour: int = 18) -> str:
    return (NOW + timedelta(days=days)).replace(hour=hour, minute=0, second=0).isoformat()


def event(i: int, **kw) -> dict:
    base = {
        "id": f"e2e{i:09d}", "title": f"Flutter Workshop {i}", "description": "Hands-on session.", "start": iso(3), "end": None, "all_day": False,
        "city": "amman", "venue": "PSUT", "online": False, "organizer": "GDG Amman", "organizer_type": "community", "is_government": False,
        "university": None, "price": "free", "event_type": "workshop", "fields": ["tech"], "registration_url": "https://example.org/register",
        "registration_deadline": None, "url": "https://example.org/e", "image": None,
        "sources": [{"id": "gdg", "name": "GDG Amman", "url": "https://gdg.community.dev/gdg-amman/"}],
        "status": "upcoming", "last_checked": NOW.isoformat(), "first_seen": NOW.isoformat(),
    }
    base.update(kw)
    return base


def fixture() -> dict:
    hostile = f'<img src=x onerror="{X}"><script>{X}</script>'
    events = [
        event(1, title="Flutter Bootcamp", start=iso(2), registration_deadline=iso(1, 23)),
        event(2, title="AI Hackathon", event_type="hackathon", fields=["ai", "tech"], city="zarqa", university="hu", organizer="GDG on Campus Hashemite University", organizer_type="academic", start=iso(20)),
        event(3, title="Online Security Talk", event_type="webinar", fields=["cyber", "tech"], city="aqaba", online=True, start=iso(5)),  # online + a city
        event(4, title="Cloud Study Jam", city="online", online=True, start=iso(40), fields=["tech"]),
        event(5, title="Civil Engineering Forum", event_type="conference", fields=["engineering"], city="irbid", organizer="نقابة المهندسين الأردنيين", organizer_type="nonprofit", is_government=False, start=iso(12), price="paid"),
        event(6, title="Startup Night", event_type="meetup", fields=["business"], start=NOW.isoformat(), end=iso(0.2, 23)),  # happening now
        event(7, title="Old DevFest", status="past", start=iso(-10)),
        # ---- hostile data ----
        event(8, title=hostile, description=hostile, organizer=f'"><svg onload="{X}">', venue=hostile, fields=["tech"],
              registration_url=f"javascript:{X}", url=f"JaVaScRiPt:{X}", start=iso(4),
              sources=[{"id": "evil", "name": hostile, "url": f"javascript:{X}"}, {"id": "evil2", "name": "data", "url": "data:text/html,<script>alert(1)</script>"}]),
        event(9, id=f'"><img src=x onerror="{X}">', title="Bad id event"),  # must be dropped by the site
        event(10, title="Description with link", description='<a href="javascript:alert(1)">click</a>', fields=["tech"], start=iso(6)),
    ]
    meta = {
        "generated_at": NOW.isoformat(), "next_refresh_at": iso(0.25), "refresh_hours": 6, "counts": {"upcoming": 8, "archive": 1},
        "sources": [{"id": "gdg", "name": "GDG Amman", "url": "https://gdg.community.dev/gdg-amman/", "ok": True},
                    {"id": "evil", "name": hostile, "url": f"javascript:{X}", "ok": False}],
        "organizations": [{"name": "GDG Amman", "type": "community", "gov": False, "upcoming": 3},
                          {"name": "IEEE Jordan Section", "type": "community", "gov": False, "upcoming": 0},
                          {"name": hostile, "type": "other", "gov": False, "upcoming": 0}],
    }
    return {"meta": meta, "events": events}


def serve(root: Path) -> tuple[str, http.server.ThreadingHTTPServer]:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):  # keep test output readable
            pass

    handler = functools.partial(Quiet, directory=str(root))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}/", srv


def check(cond: bool, name: str) -> None:
    global PASSES
    if cond:
        PASSES += 1
        print(f"  ok   {name}")
    else:
        FAILS.append(name)
        print(f"  FAIL {name}")


async def no_xss(page: Page, where: str, dialogs: list) -> None:
    ran = await page.evaluate("window.__xss === 1")
    bad_links = await page.evaluate("[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => /^\\s*(javascript|data|vbscript):/i.test(h))")
    raw_tags = await page.evaluate("document.querySelectorAll('#root script, #root img[onerror], #root svg[onload], #root iframe').length")
    check(not ran and not dialogs and not bad_links and raw_tags == 0, f"no XSS: {where}")


async def cards(page: Page) -> int:
    return await page.evaluate("document.querySelectorAll('.ev, .ticket').length")


async def phone_suite(b, base: str) -> None:
    print("Phone (390×844)")
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    # Never reach the real email backend from tests: answer form posts locally.
    await ctx.route("https://script.google.com/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
    page = await ctx.new_page()
    dialogs: list = []
    errors: list[str] = []
    page.on("dialog", lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))

    await page.goto(base)
    await page.wait_for_selector(".mp__grid")
    check(True, "first visit asks for the major")
    await no_xss(page, "page load with hostile data", dialogs)
    await page.click(".mp__opt >> nth=0")  # IT
    await page.wait_for_timeout(300)
    check(await page.locator(".mp__grid").count() == 0, "picking a major closes the question")
    check("field=tech" in page.url, "major becomes the active field")

    await page.reload()
    await page.wait_for_selector(".ev")
    check(await page.locator(".mp__grid").count() == 0, "reload: major is remembered (not asked again)")
    check((await page.locator(".chip--mine").inner_text()).find("★") >= 0, "reload: my-major chip is shown")
    page2 = await ctx.new_page()
    await page2.goto(base)
    await page2.wait_for_selector(".ev")
    check(await page2.locator(".mp__grid").count() == 0, "new tab: major is remembered")
    check(await page2.evaluate("document.querySelector('.chip--on')?.textContent.includes('★')"), "new tab: opens on my major")
    await page2.close()

    await page.goto(base + "#/major")
    await page.wait_for_selector(".mp__grid")
    await page.click(".mp__all")
    await page.wait_for_timeout(200)
    await page.reload()
    await page.wait_for_selector(".ev")
    check(await page.locator(".mp__grid").count() == 0, "reload after 'show all' does not ask again")

    # every city option lists exactly the number it shows
    await page.goto(base + "?archive=0")
    await page.wait_for_selector(".ev")
    await page.click(".fbtn")
    await page.wait_for_selector(".panel .opt")
    city_opts = await page.evaluate("[...document.querySelectorAll('.panel .fp__sec')][1].querySelectorAll('.opt').length")
    mismatches = []
    for i in range(city_opts):
        sec = page.locator(".panel .fp__sec").nth(1).locator(".opt").nth(i)
        label = (await sec.locator(".opt__label").inner_text()).strip()
        n = int(await sec.locator(".opt__n").inner_text())
        if n == 0:
            continue
        await sec.click()
        await page.wait_for_timeout(120)
        shown = await page.evaluate("+document.querySelector('.panel__foot .btn--primary').textContent.match(/\\d+/)[0]")
        if shown != n:
            mismatches.append(f"{label}: option {n} vs list {shown}")
        await sec.click()  # unselect
        await page.wait_for_timeout(80)
    check(not mismatches, "every city count matches its results (incl. Online)" + (f" — {mismatches}" if mismatches else ""))

    await page.locator(".panel .fp__sec").nth(1).locator(".opt", has_text="أونلاين").click()
    await page.click(".panel__foot .btn--primary")
    await page.wait_for_timeout(300)
    check(await page.locator(".panel").count() == 0, "'Show N events' closes the filter sheet")
    check(await cards(page) == 2, "Online filter lists both online events")
    check(await page.locator(".active__pill").count() == 1, "active filter pill is shown")
    await page.click(".active__pill")
    await page.wait_for_timeout(200)
    check(await page.locator(".active__pill").count() == 0, "removing the pill clears the filter")

    await page.click(".fbtn")
    await page.wait_for_selector(".panel")
    await page.go_back()
    await page.wait_for_timeout(300)
    check(await page.locator(".panel").count() == 0, "phone back button closes the filter sheet")

    # organizers: all followed ones are listed, even with nothing upcoming
    await page.click(".fbtn")
    await page.fill(".panel .fp__find", "IEEE")
    check(await page.locator(".panel .opt", has_text="IEEE Jordan Section").count() == 1, "followed organizer with 0 events is listed and searchable")
    await page.locator(".panel .opt", has_text="IEEE Jordan Section").click()
    await page.click(".panel__foot .btn--primary")
    await page.wait_for_timeout(250)
    check(await page.locator(".empty").count() == 1, "empty organizer shows a helpful message")
    await page.click(".empty .btn >> nth=0")
    await page.wait_for_timeout(200)

    # event sheet
    await page.click(".ev__hit >> nth=0")
    await page.wait_for_selector(".es__title")
    check(True, "tapping a card opens its details")
    await page.go_back()
    await page.wait_for_timeout(250)
    check(await page.locator(".es__title").count() == 0, "back button closes the details")

    # the hostile event: opened directly, every link must be safe
    await page.goto(base + "#/e/e2e000000008")
    await page.wait_for_selector(".es__title")
    await no_xss(page, "hostile event details", dialogs)
    check(await page.locator(".actions .btn--primary").count() == 0, "javascript: registration link is not shown")
    await page.click(".panel__close")
    await page.wait_for_timeout(200)

    check(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "no sideways scrolling on a phone")
    # language
    await page.click(".topbtn:not(.topbtn--ig) >> nth=0")
    await page.wait_for_timeout(200)
    check(await page.evaluate("document.documentElement.dir") == "ltr", "English switches the page to left-to-right")
    await page.reload()
    await page.wait_for_selector(".ev")
    check(await page.evaluate("document.documentElement.lang") == "en", "language is remembered after reload")
    await page.click(".topbtn:not(.topbtn--ig) >> nth=0")

    # forms (backend not configured in this build: they must say so, not fail silently)
    for route in ("alerts", "contact", "suggest"):
        await page.goto(base + "#/" + route)
        await page.wait_for_selector(".form")
    await page.goto(base + "#/contact")
    await page.wait_for_selector(".form")
    await page.fill("input[name=name]", "Test")
    await page.fill("input[name=email]", "test@example.org")
    await page.fill("textarea[name=message]", "Hello Sharik team")
    await page.click(".form .btn--primary")
    await page.wait_for_selector(".notice")
    check(await page.locator(".notice").count() == 1, "contact form gives feedback")
    await page.goto(base + "#/menu")
    await page.wait_for_selector(".menu")
    check(True, "menu opens")
    await no_xss(page, "after all phone flows", dialogs)
    check(not errors, "no console errors on phone" + (f": {errors[:3]}" if errors else ""))
    await ctx.close()


async def attack_suite(b, base: str) -> None:
    print("XSS attacks through the address bar and hash")
    ctx = await b.new_context()
    await ctx.add_init_script("localStorage.setItem('sharik.welcomed','1')")
    page = await ctx.new_page()
    dialogs: list = []
    page.on("dialog", lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
    payloads = [
        f"<img src=x onerror={X}>", f'"><svg onload={X}>', f"javascript:{X}", f"</script><script>{X}</script>", "{{constructor.constructor('" + X + "')()}}",
    ]
    from urllib.parse import quote

    for p in payloads:
        for key in ("q", "organizer", "field", "city", "when", "type", "lang"):
            await page.goto(f"{base}?{key}={quote(p)}")
            await page.wait_for_timeout(120)
        await page.goto(f"{base}#/e/{quote(p)}")
        await page.wait_for_timeout(120)
        await page.goto(f"{base}#/{quote(p)}")
        await page.wait_for_timeout(120)
    await page.goto(f"{base}?when=constructor&price=__proto__&type=toString")
    await page.wait_for_timeout(300)
    check(await page.locator(".active__pill").count() == 0, "prototype names in the URL are ignored")
    await page.goto(f"{base}?q={quote(payloads[0])}")
    await page.wait_for_timeout(300)
    check(await page.input_value(".search input") == payloads[0], "search payload shows as plain text in the box")
    await page.goto(base)
    await page.wait_for_timeout(300)
    await page.evaluate("localStorage.setItem('sharik.major', '<img src=x onerror=window.__xss=1>')")
    await page.reload()
    await page.wait_for_timeout(300)
    check(await page.locator(".chip--mine").count() == 0, "tampered saved major is ignored")
    await no_xss(page, "address-bar, hash and storage payloads", dialogs)
    await ctx.close()


async def blocked_storage_suite(b, base: str) -> None:
    print("Browser with localStorage blocked (strict privacy mode)")
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    await ctx.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })")
    page = await ctx.new_page()
    await page.goto(base)
    await page.wait_for_selector(".mp__grid")
    await page.click(".mp__opt >> nth=3")
    await page.reload()
    await page.wait_for_timeout(500)
    check(await page.locator(".mp__grid").count() == 0, "major remembered via cookie when storage is blocked")
    await ctx.close()


async def desktop_suite(b, base: str) -> None:
    print("Desktop (1366×860)")
    ctx = await b.new_context(viewport={"width": 1366, "height": 860})
    await ctx.add_init_script("localStorage.setItem('sharik.welcomed','1')")
    page = await ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(base)
    await page.wait_for_selector(".ev")
    check(await page.locator(".side").is_visible(), "filters sit beside the events")
    check(not await page.locator(".fbtn").is_visible(), "no filter button needed on desktop")
    check(await page.locator(".ticket").count() >= 2, "'This week' strip shows the next 7 days")
    check(await page.locator(".pill--live").count() >= 1, "'Happening now' badge appears")
    check(await page.locator(".ev__alert, .ticket__alert").count() >= 1, "registration-deadline alert appears (cards and 'This week')")
    await page.locator(".side .fp__sec").nth(3).locator(".opt", has_text="الجامعة الهاشمية").click()
    await page.wait_for_timeout(200)
    check(await cards(page) == 1, "university filter")
    await page.locator(".side .fp__sec").nth(3).locator(".opt", has_text="الجامعة الهاشمية").click()
    await page.click(".seg >> text=المنتهية")
    await page.wait_for_timeout(200)
    check(await page.locator(".ev").count() == 1, "ended events in the archive")
    check(not errors, "no console errors on desktop")
    await ctx.close()


async def main() -> int:
    if not (DIST / "index.html").exists():
        print("Build first: npm run build")
        return 2
    tmp = Path(tempfile.mkdtemp())
    shutil.copytree(DIST, tmp, dirs_exist_ok=True)
    (tmp / "data").mkdir(exist_ok=True)
    (tmp / "data" / "events.json").write_text(json.dumps(fixture(), ensure_ascii=False), encoding="utf-8")
    base, srv = serve(tmp)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for suite in (phone_suite, attack_suite, blocked_storage_suite, desktop_suite):
            try:
                await suite(b, base)
            except Exception as e:  # a crashed flow is a failure, the rest still runs
                FAILS.append(f"{suite.__name__} crashed: {e}")
                print(f"  FAIL {suite.__name__} crashed: {str(e)[:300]}")
        await b.close()
    srv.shutdown()
    print(f"\n{PASSES} passed, {len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
