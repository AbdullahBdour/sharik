import { useI18n } from "../lib/i18n";
import { CITY, FIELD_SHORT, TYPE } from "../lib/labels";
import { daysUntil, deadlineLabel, isLive, parts, untilLabel } from "../lib/format";
import type { SharikEvent } from "../lib/types";

export function Countdown({ ev }: { ev: SharikEvent }) {
  const { t } = useI18n();
  if (ev.status === "past") return null;
  if (isLive(ev)) return <span className="pill pill--live"><i aria-hidden="true" />{t("live")}</span>;
  const d = daysUntil(ev.start);
  return <span className={"pill" + (d <= 1 ? " pill--soon" : "")}>{untilLabel(d, t)}</span>;
}

export function EventCard({ ev, onOpen, index }: { ev: SharikEvent; onOpen: (id: string) => void; index: number }) {
  const { lang, t } = useI18n();
  const p = parts(ev.start, lang);
  const deadline = deadlineLabel(ev, t);
  const place = ev.online ? CITY[lang].online : CITY[lang][ev.city ?? ""] ?? "";
  const field = ev.fields.find((f) => f !== "other");
  return (
    <li className={`ev ev--${field ?? "other"}` + (ev.status === "cancelled" ? " ev--cancelled" : "")} style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}>
      <a className="ev__hit" href={`#/e/${ev.id}`} onClick={(e) => { e.preventDefault(); onOpen(ev.id); }}>
        <div className="ev__date" aria-hidden="true">
          <b>{p.day}</b>
          <span>{p.month}</span>
        </div>
        <div className="ev__body">
          <div className="ev__meta">
            <span className="ev__type">{TYPE[lang][ev.event_type] ?? TYPE[lang].other}</span>
            {field && <span className="ev__field">{FIELD_SHORT[lang][field]}</span>}
            <Countdown ev={ev} />
            {ev.price === "free" && <span className="pill pill--free">{t("free")}</span>}
          </div>
          <h3 className="ev__title">{ev.title}</h3>
          <p className="ev__sub">
            <span>{ev.organizer ?? t("unknownOrg")}</span>
            {place && <span className="ev__place">{place}</span>}
          </p>
          {deadline && <p className="ev__alert">{deadline}</p>}
        </div>
      </a>
    </li>
  );
}

export function WeekStrip({ events, onOpen }: { events: SharikEvent[]; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  if (!events.length) return null;
  return (
    <section className="week" aria-label={t("thisWeek")}>
      <h2 className="week__title">{t("thisWeek")} <small>{events.length}</small></h2>
      <div className="week__rail">
        {events.map((ev, i) => {
          const p = parts(ev.start, lang);
          return (
            <a key={ev.id} className={`ticket ticket--${i % 4}`} href={`#/e/${ev.id}`} onClick={(e) => { e.preventDefault(); onOpen(ev.id); }}>
              <div className="ticket__top">
                <span className="ticket__day">{p.weekday}<b>{p.day}</b></span>
                <Countdown ev={ev} />
              </div>
              <h3 className="ticket__title">{ev.title}</h3>
              <p className="ticket__org">{ev.organizer}</p>
              {deadlineLabel(ev, t) && <p className="ticket__alert">{deadlineLabel(ev, t)}</p>}
            </a>
          );
        })}
      </div>
    </section>
  );
}
