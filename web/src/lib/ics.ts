import { safeUrl } from "./safe";
import type { SharikEvent } from "./types";

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/[\\,;]/g, (c) => "\\" + c).replace(/\r?\n|\r/g, "\\n");

/** Download a single event as an .ics file (works with Google, Apple and Outlook calendars). */
export function downloadIcs(ev: SharikEvent) {
  const end = ev.end ?? new Date(new Date(ev.start).getTime() + 2 * 3600 * 1000).toISOString();
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sharik//AR", "BEGIN:VEVENT",
    `UID:${ev.id}@sharik`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(ev.start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(ev.title)}`, `DESCRIPTION:${esc(ev.description || "")}`, `LOCATION:${esc(ev.venue || "")}`, `URL:${safeUrl(ev.registration_url) ?? safeUrl(ev.url) ?? ""}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `sharik-${ev.id.replace(/[^\w-]/g, "")}.ics` });
  a.click();
  URL.revokeObjectURL(a.href);
}

export function googleCalendarUrl(ev: SharikEvent) {
  const end = ev.end ?? new Date(new Date(ev.start).getTime() + 2 * 3600 * 1000).toISOString();
  const p = new URLSearchParams({ action: "TEMPLATE", text: ev.title, dates: `${stamp(ev.start)}/${stamp(end)}`, details: `${ev.description}\n${safeUrl(ev.registration_url) ?? safeUrl(ev.url) ?? ""}`, location: ev.venue || "" });
  return `https://calendar.google.com/calendar/render?${p}`;
}
