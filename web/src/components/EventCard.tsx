import { CITY, FIELD, TYPE } from "../lib/labels";
import { daysUntil, parts, untilLabel, whenLabel } from "../lib/format";
import type { SharikEvent } from "../lib/types";

export function DateTile({ iso, muted }: { iso: string; muted?: boolean }) {
  const p = parts(iso);
  return (
    <div className={"tile" + (muted ? " tile--muted" : "")} aria-hidden="true">
      <span className="tile__month">{p.month}</span>
      <span className="tile__day">{p.day}</span>
      <span className="tile__weekday">{p.weekday}</span>
    </div>
  );
}

export function EventCard({ ev, index, onOpen }: { ev: SharikEvent; index: number; onOpen: (id: string) => void }) {
  const d = daysUntil(ev.start);
  const deadlineDays = ev.registration_deadline ? daysUntil(ev.registration_deadline) : null;
  const closingSoon = deadlineDays !== null && deadlineDays >= 0 && deadlineDays <= 5 && ev.status === "upcoming";
  const isPast = ev.status === "past";
  return (
    <li className="card" style={{ ["--i" as string]: index }}>
      <button className="card__hit" onClick={() => onOpen(ev.id)} aria-label={`تفاصيل: ${ev.title}`}>
        <DateTile iso={ev.start} muted={isPast} />
        <div className="card__body">
          <div className="card__eyebrow">
            <span className={"type type--" + ev.event_type}>{TYPE[ev.event_type] ?? TYPE.other}</span>
            {ev.fields.filter((f) => f !== "other").slice(0, 2).map((f) => (
              <span key={f} className="field">{FIELD[f]}</span>
            ))}
            {ev.status === "cancelled" && <span className="flag flag--bad">أُلغيت</span>}
            {ev.status === "postponed" && <span className="flag flag--warn">أُجّلت</span>}
          </div>
          <h3 className="card__title">{ev.title}</h3>
          <p className="card__org">
            {ev.organizer ?? "جهة غير محددة"}
            {ev.is_government && <span className="gov">حكومي</span>}
          </p>
          <ul className="card__meta">
            <li>{ev.online ? "أونلاين" : CITY[ev.city ?? ""] ?? "الأردن"}{ev.venue && !ev.online ? <span className="muted"> · {ev.venue}</span> : null}</li>
            <li>{whenLabel(ev)}</li>
            {ev.price !== "unknown" && <li className={"price price--" + ev.price}>{ev.price === "free" ? "مجانية" : "مدفوعة"}</li>}
          </ul>
        </div>
        <div className="card__aside">
          {!isPast && <span className={"countdown" + (d <= 2 ? " countdown--soon" : "")}>{untilLabel(Math.max(0, d))}</span>}
          {closingSoon && <span className="deadline">التسجيل يُغلق {untilLabel(deadlineDays!)}</span>}
        </div>
      </button>
    </li>
  );
}
