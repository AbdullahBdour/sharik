/** Security helpers: everything here treats event data and the address bar as untrusted. */

/** Only plain web links may become an href. Blocks javascript:, data:, vbscript:, file: and anything malformed. */
export function safeUrl(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 2000) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Event ids are short hex strings made by the pipeline; anything else is refused. */
export const safeId = (id: unknown): string | null => (typeof id === "string" && /^[a-z0-9]{6,40}$/i.test(id) ? id : null);

/** Plain text of bounded length (for search text and organizer names that come from the address bar). */
export const safeText = (s: unknown, max = 120): string => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max) : "");
