import { BACKEND_URL } from "../config";

export type SendResult = "ok" | "not_ready" | "error";

/** Post a form to the Apps Script backend. A form-encoded POST needs no CORS preflight. */
export async function send(action: "subscribe" | "contact" | "suggest", data: Record<string, string>): Promise<SendResult> {
  if (!BACKEND_URL) return "not_ready";
  const body = new URLSearchParams({ action, ...data });
  try {
    const r = await fetch(BACKEND_URL, { method: "POST", body });
    const j = await r.json().catch(() => ({ ok: r.ok }));
    return j.ok ? "ok" : "error";
  } catch {
    // Some browsers can't read Apps Script's redirected answer: send it without reading the reply.
    try {
      await fetch(BACKEND_URL, { method: "POST", body, mode: "no-cors" });
      return "ok";
    } catch {
      return "error";
    }
  }
}

/** Numbers for the admin dashboard. The password is checked by the backend; nothing here is public. */
export interface Stats {
  ok: true;
  from: string;
  to: string;
  days: { date: string; views: number; visitors: number; newVisitors: number }[];
  totals: Record<string, number>;
  visitors: number;
  newVisitors: number;
  views: number;
  countries: Record<string, number>;
  devices: Record<string, number>;
  langs: Record<string, number>;
  refs: Record<string, number>;
  hours: number[];
  weekdays: number[];
  events: Record<string, Record<string, number>>;
  sources: Record<string, number>;
  majors: Record<string, number>;
  filters: Record<string, number>;
  searches: Record<string, number>;
  nores: Record<string, number>;
  social?: Record<string, number>;
  rows: number;
}

export type StatsResult = Stats | { ok: false; error: string };

export async function fetchStats(key: string, days: number): Promise<StatsResult> {
  if (!BACKEND_URL) return { ok: false, error: "not_ready" };
  try {
    const r = await fetch(BACKEND_URL, { method: "POST", body: new URLSearchParams({ action: "stats", key, days: String(days) }) });
    return (await r.json()) as StatsResult;
  } catch {
    return { ok: false, error: "network" };
  }
}
