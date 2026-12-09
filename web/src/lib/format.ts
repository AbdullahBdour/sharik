import type { SharikEvent } from "./types";

const LOCALE = "ar-JO-u-nu-latn";
const TZ = "Asia/Amman";

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, ...opts });
const dayF = fmt({ day: "numeric" });
const monthF = fmt({ month: "long" });
const weekdayF = fmt({ weekday: "long" });
const timeF = fmt({ hour: "numeric", minute: "2-digit" });
const fullF = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthYearF = fmt({ month: "long", year: "numeric" });

export const parts = (iso: string) => {
  const d = new Date(iso);
  return { day: dayF.format(d), month: monthF.format(d), weekday: weekdayF.format(d) };
};
export const fullDate = (iso: string) => fullF.format(new Date(iso));
export const time = (iso: string) => timeF.format(new Date(iso));
export const monthYear = (iso: string) => monthYearF.format(new Date(iso));

/** Calendar day in Amman as YYYY-MM-DD (for grouping and comparisons). */
export const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function daysUntil(iso: string, now = new Date()): number {
  const a = new Date(dayKey(now) + "T00:00:00Z").getTime();
  const b = new Date(dayKey(new Date(iso)) + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000);
}

export function whenLabel(ev: SharikEvent): string {
  if (ev.all_day) return "طوال اليوم";
  const s = time(ev.start);
  if (!ev.end) return s;
  const sameDay = dayKey(new Date(ev.start)) === dayKey(new Date(ev.end));
  return sameDay ? `${s} – ${time(ev.end)}` : `${s} · حتى ${parts(ev.end).day} ${parts(ev.end).month}`;
}

export function relative(iso: string, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return "الآن";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const h = Math.round(mins / 60);
  if (h < 24) return h === 1 ? "قبل ساعة" : h === 2 ? "قبل ساعتين" : `قبل ${h} ساعات`;
  const d = Math.round(h / 24);
  return d === 1 ? "قبل يوم" : `قبل ${d} أيام`;
}

export function untilLabel(days: number): string {
  if (days === 0) return "اليوم";
  if (days === 1) return "غداً";
  if (days === 2) return "بعد يومين";
  if (days <= 10) return `بعد ${days} أيام`;
  return `بعد ${days} يوماً`;
}
