import { useState } from "react";
import { useI18n } from "../lib/i18n";
import { CITY, FIELD, ORG_TYPE, TYPE, UNI } from "../lib/labels";
import { deadlineLabel, fullDate, relative, whenLabel } from "../lib/format";
import { downloadIcs, googleCalendarUrl } from "../lib/ics";
import { safeUrl } from "../lib/safe";
import { track } from "../lib/track";
import type { SharikEvent } from "../lib/types";
import { Countdown, NewTag } from "./EventCard";
import { Modal } from "./Modal";

export function EventSheet({ ev, onClose }: { ev: SharikEvent; onClose: () => void }) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}#/e/${ev.id}`;
  const share = `https://wa.me/?text=${encodeURIComponent(`${ev.title}\n${fullDate(ev.start, lang)}\n${link}`)}`;
  const isPast = ev.status === "past";
  const deadline = deadlineLabel(ev, t);
  const place = ev.online ? CITY[lang].online : CITY[lang][ev.city ?? ""] ?? "";
  const register = safeUrl(ev.registration_url) ?? safeUrl(ev.url);

  const actions = (
    <div className="actions">
      {!isPast && ev.status !== "cancelled" && register && (
        <a className="btn btn--primary btn--wide" href={register} target="_blank" rel="noopener noreferrer" onClick={() => track("register", ev.id)}>{t("register")} ↗</a>
      )}
      <div className="actions__row">
        {!isPast && <a className="btn" href={googleCalendarUrl(ev)} target="_blank" rel="noopener noreferrer" onClick={() => track("gcal", ev.id)}>{t("addGoogle")}</a>}
        {!isPast && <button className="btn" onClick={() => { track("ics", ev.id); downloadIcs(ev); }}>{t("ics")}</button>}
        <a className="btn" href={share} target="_blank" rel="noopener noreferrer" onClick={() => track("whatsapp", ev.id)}>{t("whatsapp")}</a>
        <button className="btn" onClick={() => { track("copy", ev.id); navigator.clipboard?.writeText(link).then(() => setCopied(true)); }}>{copied ? t("copied") : t("copy")}</button>
      </div>
    </div>
  );

  return (
    <Modal onClose={onClose} label={ev.title} footer={actions}>
      <article className="es">
        <div className="es__meta">
          <span className="ev__type">{TYPE[lang][ev.event_type] ?? TYPE[lang].other}</span>
          <NewTag ev={ev} />
          <Countdown ev={ev} />
          {ev.is_government && <span className="pill pill--gov">{t("gov")}</span>}
        </div>
        <h2 className="es__title">{ev.title}</h2>
        <p className="es__org">
          {ev.organizer ?? t("unknownOrg")} <span className="muted">· {ORG_TYPE[lang][ev.organizer_type] ?? ORG_TYPE[lang].other}</span>
        </p>
        {deadline && <p className="ev__alert">{deadline}</p>}
        {ev.status === "cancelled" && <p className="notice notice--bad">{t("cancelled")}</p>}
        {ev.status === "postponed" && <p className="notice notice--warn">{t("postponed")}</p>}

        <dl className="facts">
          <div><dt>{t("date")}</dt><dd>{fullDate(ev.start, lang)}<span>{whenLabel(ev, lang, t)}</span></dd></div>
          <div><dt>{t("place")}</dt><dd>{place || "—"}{ev.venue && !ev.online && <span>{ev.venue}</span>}{ev.university && UNI[lang][ev.university] && ev.venue !== UNI[lang][ev.university] && <span>{UNI[lang][ev.university]}</span>}</dd></div>
          <div><dt>{t("fees")}</dt><dd>{ev.price === "free" ? t("free") : ev.price === "paid" ? t("paid") : <span>{t("feesUnknown")}</span>}</dd></div>
          {ev.registration_deadline && <div><dt>{t("deadline")}</dt><dd>{fullDate(ev.registration_deadline, lang)}</dd></div>}
        </dl>

        <div className="es__fields">{ev.fields.filter((f) => f !== "other").map((f) => <span key={f} className="tag">{FIELD[lang][f]}</span>)}</div>
        {ev.description && <p className="es__desc" dir="auto">{ev.description}</p>}

        <footer className="es__foot">
          <span>{t("source")}: {ev.sources.map((s, i) => <span key={s.url + i}>{i > 0 && "، "}{safeUrl(s.url) ? <a href={safeUrl(s.url)!} target="_blank" rel="noopener noreferrer" onClick={() => track("source", s.id)}>{s.name}</a> : s.name}</span>)}</span>
          <span>{t("checked", { ago: relative(ev.last_checked, t) })}</span>
        </footer>
      </article>
    </Modal>
  );
}
