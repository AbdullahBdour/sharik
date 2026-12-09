import { daysUntil, dayKey, monthYear } from "./format";
import type { Filters, SharikEvent } from "./types";

const fold = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");

export function applyFilters(events: SharikEvent[], f: Filters, now = new Date()): SharikEvent[] {
  const q = fold(f.q.trim());
  return events.filter((e) => {
    const isPast = e.status === "past";
    if (f.archive !== isPast) return false;
    if (f.field && !e.fields.includes(f.field)) return false;
    if (f.city && e.city !== f.city) return false;
    if (f.organizer && e.organizer !== f.organizer) return false;
    if (f.sector === "gov" && !e.is_government) return false;
    if (f.sector === "nongov" && e.is_government) return false;
    if (f.price && e.price !== f.price) return false;
    if (f.type && e.event_type !== f.type) return false;
    if (f.when && !isPast) {
      const d = daysUntil(e.start, now);
      if (f.when === "week" && d > 7) return false;
      if (f.when === "month" && d > 31) return false;
    }
    if (q && !fold([e.title, e.description, e.organizer, e.venue].join(" ")).includes(q)) return false;
    return true;
  });
}

export interface Group {
  key: string;
  label: string;
  events: SharikEvent[];
}

/** Upcoming: Today / This week / Later this month / then one group per month. Archive: by month, newest first. */
export function groupEvents(events: SharikEvent[], archive: boolean, now = new Date()): Group[] {
  const groups = new Map<string, Group>();
  const sorted = [...events].sort((a, b) => (archive ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start)));
  const thisMonth = dayKey(now).slice(0, 7);
  for (const e of sorted) {
    let key: string, label: string;
    const d = daysUntil(e.start, now);
    if (!archive && d <= 0) [key, label] = ["today", "اليوم وما يجري الآن"];
    else if (!archive && d <= 7) [key, label] = ["week", "خلال الأسبوع القادم"];
    else if (!archive && dayKey(new Date(e.start)).slice(0, 7) === thisMonth) [key, label] = ["month", "لاحقاً هذا الشهر"];
    else [key, label] = [dayKey(new Date(e.start)).slice(0, 7), monthYear(e.start)];
    if (!groups.has(key)) groups.set(key, { key, label, events: [] });
    groups.get(key)!.events.push(e);
  }
  return [...groups.values()];
}

export function readFilters(search: string): Partial<Filters> {
  const p = new URLSearchParams(search);
  const out: Record<string, unknown> = {};
  for (const k of ["q", "field", "city", "organizer", "sector", "price", "type", "when"]) if (p.get(k)) out[k] = p.get(k);
  if (p.get("archive") === "1") out.archive = true;
  return out as Partial<Filters>;
}

export function writeFilters(f: Filters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (k === "archive") v && p.set("archive", "1");
    else if (v) p.set(k, String(v));
  }
  const s = p.toString();
  return s ? "?" + s : "";
}
