import { describe, expect, it } from "vitest";
import { applyFilters, countBy, fieldsOf, isNew, placeOf, readFilters, writeFilters } from "./filter";
import { daysUntil, deadlineLabel, untilLabel } from "./format";
import { safeId, safeText, safeUrl } from "./safe";
import { EMPTY_FILTERS, type Filters, type SharikEvent } from "./types";

const NOW = new Date("2026-12-09T12:00:00+03:00");
const t = (k: string, v?: Record<string, string | number>) => k + (v ? JSON.stringify(v) : "");

function ev(p: Partial<SharikEvent>): SharikEvent {
  return {
    id: "abc123def456", title: "Flutter Workshop", description: "", start: "2026-12-12T10:00:00+03:00", end: null, all_day: false,
    city: "amman", venue: null, online: false, organizer: "GDG Amman", organizer_type: "community", is_government: false, university: null,
    price: "free", event_type: "workshop", fields: ["tech"], registration_url: null, registration_deadline: null, url: "https://example.org/e",
    image: null, sources: [], status: "upcoming", last_checked: "2026-12-09T09:00:00+03:00", first_seen: "2026-12-01T09:00:00+03:00", ...p,
  };
}
const F = (p: Partial<Filters> = {}): Filters => ({ ...EMPTY_FILTERS, ...p });

describe("city filter and counts agree (the 'Online shows 2 but lists 0' bug)", () => {
  const events = [
    ev({ id: "aaaaaa000001", city: "aqaba", online: true }), // online event that also names a city
    ev({ id: "aaaaaa000002", city: "online", online: true }),
    ev({ id: "aaaaaa000003", city: "amman" }),
  ];
  it("puts online events under Online", () => {
    expect(events.map(placeOf)).toEqual(["online", "online", "amman"]);
  });
  it("lists exactly as many events as each city option shows", () => {
    const counts = countBy(events, F(), "city", (e) => [placeOf(e)], NOW);
    for (const [city, n] of Object.entries(counts)) expect(applyFilters(events, F({ city }), NOW)).toHaveLength(n);
    expect(counts).toEqual({ online: 2, amman: 1 });
  });
});

describe("filters", () => {
  const events = [
    ev({ id: "bbbbbb000001", fields: ["tech", "ai"], university: "hu", is_government: false }),
    ev({ id: "bbbbbb000002", fields: ["engineering"], price: "paid", is_government: true, event_type: "conference" }),
    ev({ id: "bbbbbb000003", status: "past", start: "2026-11-01T10:00:00+03:00" }),
    ev({ id: "bbbbbb000004", start: "2027-02-01T10:00:00+03:00", organizer: "وزارة الاقتصاد الرقمي والريادة" }),
  ];
  it("major, university, sector, price, type, time, archive and search each narrow the list", () => {
    expect(applyFilters(events, F({ field: "ai" }), NOW).map((e) => e.id)).toEqual(["bbbbbb000001"]);
    expect(applyFilters(events, F({ university: "hu" }), NOW)).toHaveLength(1);
    expect(applyFilters(events, F({ sector: "gov" }), NOW).map((e) => e.id)).toEqual(["bbbbbb000002"]);
    expect(applyFilters(events, F({ sector: "nongov" }), NOW)).toHaveLength(2);
    expect(applyFilters(events, F({ price: "paid" }), NOW)).toHaveLength(1);
    expect(applyFilters(events, F({ type: "conference" }), NOW)).toHaveLength(1);
    expect(applyFilters(events, F({ when: "week" }), NOW)).toHaveLength(2);
    expect(applyFilters(events, F({ archive: true }), NOW).map((e) => e.id)).toEqual(["bbbbbb000003"]);
    expect(applyFilters(events, F({ q: "الاقتصاد" }), NOW)).toHaveLength(1);
    expect(applyFilters(events, F({ q: "flutter" }), NOW)).toHaveLength(3);
  });
});

describe("address bar", () => {
  it("round-trips valid filters", () => {
    const f = F({ field: "tech", city: "zarqa", university: "hu", when: "week", q: "ai" });
    expect(readFilters(writeFilters(f, "ar"))).toMatchObject({ field: "tech", city: "zarqa", university: "hu", when: "week", q: "ai" });
  });
  it("ignores values that are not on the allowed lists", () => {
    const r = readFilters("?field=<script>&city=constructor&when=__proto__&type=toString&university=x&price=1&sector=all");
    expect(r).toEqual({});
  });
  it("keeps free text as bounded plain text", () => {
    const r = readFilters("?q=" + encodeURIComponent("<img src=x onerror=alert(1)>" + "a".repeat(500)));
    expect(r.q!.length).toBeLessThanOrEqual(120);
    expect(r.q!.startsWith("<img")).toBe(true); // shown as text only, never as HTML
  });
});

describe("safety helpers", () => {
  it("allows only http(s) links", () => {
    expect(safeUrl("https://example.org/x?y=1")).toBe("https://example.org/x?y=1");
    for (const bad of ["javascript:alert(1)", " JAVASCRIPT:alert(1)", "java\tscript:alert(1)", "data:text/html,<b>x", "vbscript:x", "/relative", "", null, 7])
      expect(safeUrl(bad), String(bad)).toBeNull();
  });
  it("accepts only pipeline-style event ids", () => {
    expect(safeId("abc123def456")).toBe("abc123def456");
    for (const bad of ['"><img src=x>', "../x", "a", "x".repeat(60), null]) expect(safeId(bad)).toBeNull();
  });
  it("strips control characters", () => {
    expect(safeText("a\u0000b\nc")).toBe("abc");
  });
});

describe("dates", () => {
  it("counts days in Amman time", () => {
    expect(daysUntil("2026-12-09T23:30:00+03:00", NOW)).toBe(0);
    expect(daysUntil("2026-12-10T00:30:00+03:00", NOW)).toBe(1);
    expect(untilLabel(0, t as never)).toBe("today");
    expect(untilLabel(1, t as never)).toBe("tomorrow");
  });
  it("warns only when registration closes within a week", () => {
    expect(deadlineLabel(ev({ registration_deadline: "2026-12-10T23:59:00+03:00" }), t as never, NOW)).toBe("closesTomorrow");
    expect(deadlineLabel(ev({ registration_deadline: "2026-12-11T23:59:00+03:00" }), t as never, NOW)).toContain("closesIn");
    expect(deadlineLabel(ev({ registration_deadline: "2026-12-09T23:59:00+03:00" }), t as never, NOW)).toBe("closesToday");
    expect(deadlineLabel(ev({ registration_deadline: "2027-01-30T23:59:00+03:00" }), t as never, NOW)).toBeNull();
    expect(deadlineLabel(ev({ registration_deadline: "2026-12-01T23:59:00+03:00" }), t as never, NOW)).toBeNull();
  });
});

describe("new tag and BIT", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("marks events first found in the last 24 hours, never ended ones", () => {
    expect(isNew(ev({ first_seen: "2026-12-10T09:00:00Z" }), now)).toBe(true);
    expect(isNew(ev({ first_seen: "2026-12-08T09:00:00Z" }), now)).toBe(false);
    expect(isNew(ev({ first_seen: "2026-12-10T09:00:00Z", status: "past" }), now)).toBe(false);
    expect(isNew(ev({ first_seen: "" }), now)).toBe(false);
  });
  it("counts IT + business events under BIT", () => {
    expect(fieldsOf(ev({ fields: ["tech", "business"] }))).toContain("bit");
    expect(fieldsOf(ev({ fields: ["tech"] }))).not.toContain("bit");
  });
});
