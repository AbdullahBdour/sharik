/** Small per-browser preferences (language, major, dismissed welcome). Storage can be blocked: never throw. */
const KEY = "sharik.";
export const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(KEY + k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) localStorage.removeItem(KEY + k);
      else localStorage.setItem(KEY + k, v);
    } catch {
      /* private mode: preference lasts for this visit only */
    }
  },
};
