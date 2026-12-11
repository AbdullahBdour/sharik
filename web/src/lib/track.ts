import { BACKEND_URL } from "../config";
import { store } from "./prefs";

/**
 * Anonymous visit counting for the admin dashboard.
 *
 * What is sent: what happened (a page view, an event opened, a link clicked), plus the visitor's country code,
 * device kind (phone/tablet/desktop), the site language and the website they came from.
 * What is never sent or stored: IP addresses, names, emails, cookies or any ID that follows a person.
 * "New" and "first visit today" are worked out in this browser from a saved date; only yes/no leaves it.
 * Browsers that send Do Not Track or Global Privacy Control are not counted, and neither is the admin's browser.
 */

export type Hit =
  | "view" | "open" | "register" | "gcal" | "ics" | "whatsapp" | "copy" | "source"
  | "major" | "filter" | "search" | "lang" | "subscribe" | "contact" | "suggest" | "nores" | "social";

type Item = { t: Hit; k: string };

const queue: Item[] = [];
let timer: number | undefined;
let country = "";
let countryReady: Promise<void> | null = null;

function disabled(): boolean {
  if (!BACKEND_URL) return true;
  if (!/^https:$/.test(location.protocol) || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return true;
  if (store.get("notrack") === "1") return true;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === "1";
}

/** Two-letter country code from Cloudflare (same site, so the security policy allows it). Only `loc` is kept. */
function loadCountry(): Promise<void> {
  if (countryReady) return countryReady;
  try {
    const c = sessionStorage.getItem("sharik.cc");
    if (c) {
      country = c;
      return (countryReady = Promise.resolve());
    }
  } catch {
    /* storage blocked */
  }
  countryReady = fetch("/cdn-cgi/trace", { cache: "no-store" })
    .then((r) => (r.ok ? r.text() : ""))
    .then((txt) => {
      const m = txt.match(/^loc=([A-Z]{2})$/m);
      country = m ? m[1] : "";
    })
    .catch(() => undefined)
    .then(() => {
      if (!country) country = /Amman/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "") ? "JO" : "XX";
      try {
        sessionStorage.setItem("sharik.cc", country);
      } catch {
        /* fine */
      }
    });
  return countryReady;
}

function device(): string {
  const w = Math.min(screen.width, screen.height);
  if (/Mobi|Android.+Mobile|iPhone/i.test(navigator.userAgent) || w < 600) return "phone";
  if (/iPad|Tablet|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && w < 1100)) return "tablet";
  return "desktop";
}

/** Where the visitor came from, as a short name: a ?utm_source / ?ref tag wins, then the referring site. */
function referrer(): string {
  const q = new URLSearchParams(location.search);
  const tag = (q.get("utm_source") || q.get("ref") || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 30);
  if (tag) return tag;
  try {
    if (!document.referrer) return "direct";
    const h = new URL(document.referrer).hostname.replace(/^(www|m|l|lm|web)\./, "");
    if (h === location.hostname) return "";
    if (/(^|\.)instagram\.com$/.test(h)) return "instagram";
    if (/(^|\.)(facebook\.com|fb\.com)$/.test(h)) return "facebook";
    if (/(^|\.)(t\.co|twitter\.com|x\.com)$/.test(h)) return "x";
    if (/(^|\.)linkedin\.com$|^lnkd\.in$/.test(h)) return "linkedin";
    if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return "whatsapp";
    if (/(^|\.)google\./.test(h)) return "google";
    if (/(^|\.)bing\.com$/.test(h)) return "bing";
    if (/(^|\.)github\.(com|io)$/.test(h)) return "github";
    return h.slice(0, 40);
  } catch {
    return "direct";
  }
}

const clean = (s: string, n = 60) => String(s).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);

function flush() {
  timer = undefined;
  if (!queue.length) return;
  const batch = queue.splice(0, 40);
  void loadCountry().then(() => {
    const body = new URLSearchParams({
      action: "track",
      hits: JSON.stringify(batch),
      c: country,
      d: device(),
      l: document.documentElement.lang === "en" ? "en" : "ar",
    });
    // A plain form POST: no preflight, and sendBeacon survives the page closing.
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(BACKEND_URL, body)) return;
    } catch {
      /* fall through */
    }
    fetch(BACKEND_URL, { method: "POST", body, mode: "no-cors", keepalive: true }).catch(() => undefined);
  });
}

/** Count something that happened. Cheap and never throws; batched and sent a few seconds later. */
export function track(t: Hit, k = "") {
  try {
    if (disabled()) return;
    queue.push({ t, k: clean(k) });
    if (queue.length >= 40) flush();
    else if (timer === undefined) timer = window.setTimeout(flush, 3000);
  } catch {
    /* counting must never break the site */
  }
}

/** Once per page load: the visit itself. `k` packs the visit facts so the backend stays one row per hit. */
export function trackVisit() {
  try {
    if (disabled()) return;
    void loadCountry();
    const today = new Date().toISOString().slice(0, 10);
    const last = store.get("seen");
    const isNew = !last;
    const firstToday = last !== today;
    store.set("seen", today);
    const ref = referrer();
    queue.push({ t: "view", k: [isNew ? "new" : "ret", firstToday ? "u" : "-", ref].join("|") });
    if (timer === undefined) timer = window.setTimeout(flush, 1500);
    addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  } catch {
    /* never break the site */
  }
}

/** The admin's own browser is left out of the numbers. */
export function setNoTrack(on: boolean) {
  store.set("notrack", on ? "1" : null);
}
export const isNoTrack = () => store.get("notrack") === "1";
