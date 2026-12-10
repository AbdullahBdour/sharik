import type { Key, Lang } from "./i18n";
import type { SharikEvent } from "./types";

type T = (k: Key, vars?: Record<string, string | number>) => string;
const TZ = "Asia/Amman";
const LOCALE: Record<Lang, string> = { ar: "ar-JO-u-nu-latn", en: "en-GB" };
const cache = new Map<string, Intl.DateTimeFormat>();
const fmt = (lang: Lang, opts: Intl.DateTimeFormatOptions) => {
  const k = lang + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new Intl.DateTimeFormat(LOCALE[lang], { timeZone: TZ, ...opts }));
  return cache.get(k)!;
};

export const parts = (iso: string, lang: Lang) => {
  const d = new Date(iso);
  return {
    day: fmt(lang, { day: "numeric" }).format(d),
    month: fmt(lang, { month: "short" }).format(d),
    weekday: fmt(lang, { weekday: "short" }).format(d),
  };
};
export const fullDate = (iso: string, lang: Lang) => fmt(lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
export const time = (iso: string, lang: Lang) => fmt(lang, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
export const monthYear = (iso: string, lang: Lang) => fmt(lang, { month: "long", year: "numeric" }).format(new Date(iso));

/** Calendar day in Amman as YYYY-MM-DD. */
export const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function daysUntil(iso: string, now = new Date()): number {
  const a = new Date(dayKey(now) + "T00:00:00Z").getTime();
  const b = new Date(dayKey(new Date(iso)) + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000);
}

export const isLive = (ev: SharikEvent, now = new Date()) => {
  const s = new Date(ev.start).getTime();
  const e = ev.end ? new Date(ev.end).getTime() : s + 2 * 3600 * 1000;
  return ev.status !== "past" && now.getTime() >= s && now.getTime() <= e;
};

export function whenLabel(ev: SharikEvent, lang: Lang, t: T): string {
  if (ev.all_day) return t("allDay");
  const s = time(ev.start, lang);
  if (!ev.end) return s;
  const sameDay = dayKey(new Date(ev.start)) === dayKey(new Date(ev.end));
  const p = parts(ev.end, lang);
  return sameDay ? `${s} – ${time(ev.end, lang)}` : `${s} · ${t("until")} ${p.day} ${p.month}`;
}

export function untilLabel(days: number, t: T): string {
  if (days <= 0) return t("today");
  if (days === 1) return t("tomorrow");
  if (days === 2) return t("inTwoDays");
  return t(days <= 10 ? "inDays" : "inDaysMany", { n: days });
}

/** "Registration closes in 2 days" when the deadline is within a week. */
export function deadlineLabel(ev: SharikEvent, t: T, now = new Date()): string | null {
  if (!ev.registration_deadline || ev.status === "past" || ev.status === "cancelled") return null;
  const d = daysUntil(ev.registration_deadline, now);
  if (d < 0 || d > 7) return null;
  if (d === 0) return t("closesToday");
  if (d === 1) return t("closesTomorrow");
  return t("closesIn", { n: d === 2 ? t("twoDays") : `${d} ${t("days")}` });
}

export function relative(iso: string, t: T, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return t("justNow");
  // Arabic counts 3–10 take a plural noun ("ساعات"), 11 and up a singular one ("ساعة"); "Many" keys hold the latter.
  const many = (n: number) => (n > 10 ? "Many" : "");
  if (mins < 60) return t(`minsAgo${many(mins)}`, { n: mins });
  const h = Math.round(mins / 60);
  if (h < 24) return h === 1 ? t("hourAgo") : h === 2 ? t("twoHoursAgo") : t(`hoursAgo${many(h)}`, { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t("dayAgo") : d === 2 ? t("twoDaysAgo") : t(`daysAgo${many(d)}`, { n: d });
}
