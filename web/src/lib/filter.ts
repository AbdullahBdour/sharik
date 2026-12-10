import { daysUntil, dayKey, monthYear } from "./format";
import type { Key, Lang } from "./i18n";
import { CITY_ORDER, TYPE, UNI } from "./labels";
import { safeText } from "./safe";
import type { Filters, SharikEvent } from "./types";

export const FIELDS = ["tech", "ai", "cyber", "bit", "business", "finance", "marketing", "design", "engineering", "energy", "medicine", "pharmacy", "health", "science", "law", "media", "education", "languages", "social", "agriculture", "sports", "other"];

/** An event's fields as students look for them: an event that is both IT and business also counts for BIT. */
export function fieldsOf(e: SharikEvent): string[] {
  const f = e.fields;
  return f.includes("tech") && f.includes("business") && !f.includes("bit") ? [...f, "bit"] : f;
}

/** Hours an event keeps its "new" tag after Sharik first finds it. */
export const NEW_HOURS = 24;
export const isNew = (e: SharikEvent, now = new Date()) =>
  e.status !== "past" && !!e.first_seen && now.getTime() - new Date(e.first_seen).getTime() < NEW_HOURS * 3600_000;

/** Where an event is, for filtering and counting alike: online events count as "online" whatever city they list. */
export const placeOf = (e: SharikEvent): string | null => (e.online || e.city === "online" ? "online" : e.city);

const fold = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");

/** Does the event pass the filters? `skip` ignores one filter (to count what each option would give). */
export function matches(e: SharikEvent, f: Filters, now = new Date(), skip?: keyof Filters): boolean {
  const isPast = e.status === "past";
  if (f.archive !== isPast) return false;
  const on = (k: keyof Filters) => k !== skip && f[k];
  if (on("field") && !fieldsOf(e).includes(f.field)) return false;
  if (on("city") && placeOf(e) !== f.city) return false;
  if (on("university") && e.university !== f.university) return false;
  if (on("organizer") && e.organizer !== f.organizer) return false;
  if (on("sector") && (f.sector === "gov") !== e.is_government) return false;
  if (on("price") && e.price !== f.price) return false;
  if (on("type") && e.event_type !== f.type) return false;
  if (on("when") && !isPast) {
    const d = daysUntil(e.start, now);
    if (f.when === "week" && d > 7) return false;
    if (f.when === "month" && d > 31) return false;
  }
  if (on("q")) {
    const q = fold(f.q.trim());
    if (q && !fold([e.title, e.description, e.organizer, e.venue].join(" ")).includes(q)) return false;
  }
  return true;
}

export const applyFilters = (events: SharikEvent[], f: Filters, now = new Date()) => events.filter((e) => matches(e, f, now));

/** Count events per value of one filter, given all the other filters. */
export function countBy(events: SharikEvent[], f: Filters, key: keyof Filters, value: (e: SharikEvent) => (string | null | undefined)[], now = new Date()) {
  const out: Record<string, number> = {};
  for (const e of events) if (matches(e, f, now, key)) for (const v of value(e)) if (v) out[v] = (out[v] ?? 0) + 1;
  return out;
}

export interface Group {
  key: string;
  label: string;
  events: SharikEvent[];
}

export function groupEvents(events: SharikEvent[], archive: boolean, lang: Lang, t: (k: Key) => string, now = new Date()): Group[] {
  const groups = new Map<string, Group>();
  const sorted = [...events].sort((a, b) => (archive ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start)));
  const thisMonth = dayKey(now).slice(0, 7);
  for (const e of sorted) {
    let key: string, label: string;
    const d = daysUntil(e.start, now);
    if (!archive && d <= 0) [key, label] = ["today", t("todayNow")];
    else if (!archive && d <= 7) [key, label] = ["week", t("nextWeek")];
    else if (!archive && dayKey(new Date(e.start)).slice(0, 7) === thisMonth) [key, label] = ["month", t("laterMonth")];
    else [key, label] = [dayKey(new Date(e.start)).slice(0, 7), monthYear(e.start, lang)];
    if (!groups.has(key)) groups.set(key, { key, label, events: [] });
    groups.get(key)!.events.push(e);
  }
  return [...groups.values()];
}

const URL_KEYS = ["q", "field", "city", "university", "organizer", "sector", "price", "type", "when"] as const;

/** Values each address-bar filter may take. Anything else in the URL is ignored (never shown, never looked up). */
const ALLOWED: Partial<Record<(typeof URL_KEYS)[number], readonly string[]>> = {
  field: FIELDS,
  city: CITY_ORDER,
  university: Object.keys(UNI.en),
  type: Object.keys(TYPE.en),
  sector: ["gov", "nongov"],
  price: ["free", "paid"],
  when: ["week", "month"],
};

export function readFilters(search: string): Partial<Filters> {
  const p = new URLSearchParams(search);
  const out: Record<string, unknown> = {};
  for (const k of URL_KEYS) {
    const v = p.get(k);
    if (!v) continue;
    const allowed = ALLOWED[k];
    if (allowed) {
      if (allowed.includes(v)) out[k] = v;
    } else out[k] = safeText(v); // q and organizer: free text, shown only as text
  }
  if (p.get("archive") === "1") out.archive = true;
  return out as Partial<Filters>;
}

export function writeFilters(f: Filters, lang: Lang): string {
  const p = new URLSearchParams();
  for (const k of URL_KEYS) if (f[k]) p.set(k, String(f[k]));
  if (f.archive) p.set("archive", "1");
  if (lang === "en") p.set("lang", "en");
  const s = p.toString();
  return s ? "?" + s : "";
}
