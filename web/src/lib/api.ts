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
