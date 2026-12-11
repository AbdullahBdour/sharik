import type { ReactNode } from "react";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "../config";
import { useI18n } from "../lib/i18n";
import { track } from "../lib/track";

/** Simple camera glyph for Instagram links (drawn here: the site's security policy allows no outside images). */
export function IgIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** A link to Sharik's Instagram. `spot` says where it sits, so the admin dashboard can tell which one people use. */
export function IgLink({ spot, className, children, label }: { spot: string; className?: string; children?: ReactNode; label?: string }) {
  return (
    <a className={className} href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label={label} onClick={() => track("social", "instagram:" + spot)}>
      {children}
    </a>
  );
}

/** "Follow us" card under the alerts banner. */
export function IgCard() {
  const { t } = useI18n();
  return (
    <IgLink spot="card" className="igcard">
      <span className="igcard__icon"><IgIcon size={26} /></span>
      <span className="igcard__text">
        <b>{t("igTitle")}</b>
        <span>{t("igText")}</span>
      </span>
      <span className="igcard__handle" dir="ltr">@{INSTAGRAM_HANDLE}</span>
    </IgLink>
  );
}
