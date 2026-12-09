/** Per-browser preferences (language, major). localStorage first; a cookie when storage is blocked
 * (some privacy modes); memory as the last resort, so the page never breaks. */
const KEY = "sharik.";
const memory = new Map<string, string>();

function cookieGet(k: string): string | null {
  const m = document.cookie.match(new RegExp("(?:^|; )" + KEY.replace(".", "\\.") + k + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : null;
}
function cookieSet(k: string, v: string | null) {
  const base = `${KEY}${k}=${v === null ? "" : encodeURIComponent(v)}; path=/; SameSite=Lax`;
  document.cookie = v === null ? base + "; max-age=0" : base + "; max-age=31536000";
}

export const store = {
  get(k: string): string | null {
    try {
      const v = localStorage.getItem(KEY + k);
      if (v !== null) return v;
    } catch {
      /* storage blocked */
    }
    try {
      const c = cookieGet(k);
      if (c !== null) return c;
    } catch {
      /* cookies blocked */
    }
    return memory.get(k) ?? null;
  },
  set(k: string, v: string | null) {
    if (v === null) memory.delete(k);
    else memory.set(k, v);
    try {
      if (v === null) localStorage.removeItem(KEY + k);
      else localStorage.setItem(KEY + k, v);
    } catch {
      /* storage blocked: the cookie below keeps it */
    }
    try {
      cookieSet(k, v);
    } catch {
      /* cookies blocked: kept in memory for this visit */
    }
  },
};
