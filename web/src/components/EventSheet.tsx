import { useEffect, useRef, useState } from "react";
import { CITY, FIELD, ORG_TYPE, TYPE } from "../lib/labels";
import { fullDate, relative, whenLabel, daysUntil, untilLabel } from "../lib/format";
import { downloadIcs, googleCalendarUrl } from "../lib/ics";
import type { SharikEvent } from "../lib/types";
import { DateTile } from "./EventCard";

export function EventSheet({ ev, onClose }: { ev: SharikEvent; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const link = `${location.origin}${location.pathname}#/e/${ev.id}`;
  const share = `https://wa.me/?text=${encodeURIComponent(`${ev.title}\n${fullDate(ev.start)}\n${link}`)}`;
  const deadline = ev.registration_deadline ? daysUntil(ev.registration_deadline) : null;
  const isPast = ev.status === "past";

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="sheet-title">
      <article className="sheet__inner">
        <button className="sheet__close" onClick={onClose} aria-label="إغلاق">×</button>
        <header className="sheet__head">
          <DateTile iso={ev.start} muted={isPast} />
          <div>
            <div className="card__eyebrow">
              <span className={"type type--" + ev.event_type}>{TYPE[ev.event_type] ?? TYPE.other}</span>
              {ev.fields.filter((f) => f !== "other").map((f) => <span key={f} className="field">{FIELD[f]}</span>)}
            </div>
            <h2 id="sheet-title" className="sheet__title">{ev.title}</h2>
            <p className="card__org">
              {ev.organizer ?? "جهة غير محددة"} <span className="muted">· {ORG_TYPE[ev.organizer_type] ?? ORG_TYPE.other}</span>
              {ev.is_government && <span className="gov">حكومي</span>}
            </p>
          </div>
        </header>

        {ev.status === "cancelled" && <p className="notice notice--bad">أعلن المنظمون إلغاء هذه الفعالية.</p>}
        {ev.status === "postponed" && <p className="notice notice--warn">أعلن المنظمون تأجيل هذه الفعالية. تحقق من الموعد الجديد في المصدر.</p>}

        <dl className="facts">
          <div><dt>الموعد</dt><dd>{fullDate(ev.start)}<br /><span className="muted">{whenLabel(ev)}</span></dd></div>
          <div><dt>المكان</dt><dd>{ev.online ? "أونلاين" : CITY[ev.city ?? ""] ?? "الأردن"}{ev.venue && !ev.online && <><br /><span className="muted">{ev.venue}</span></>}</dd></div>
          <div><dt>الرسوم</dt><dd>{ev.price === "free" ? "مجانية" : ev.price === "paid" ? "مدفوعة" : <span className="muted">غير مذكورة — راجع المصدر</span>}</dd></div>
          {ev.registration_deadline && (
            <div><dt>آخر موعد للتسجيل</dt><dd>{fullDate(ev.registration_deadline)}{deadline !== null && deadline >= 0 && !isPast && <><br /><span className="deadline">{untilLabel(deadline)}</span></>}</dd></div>
          )}
        </dl>

        {ev.description && <p className="sheet__desc">{ev.description}</p>}

        <div className="actions">
          {!isPast && ev.status !== "cancelled" && (ev.registration_url || ev.url) && (
            <a className="btn btn--primary" href={ev.registration_url || ev.url} target="_blank" rel="noopener">التسجيل والتفاصيل ↗</a>
          )}
          {!isPast && <a className="btn" href={googleCalendarUrl(ev)} target="_blank" rel="noopener">أضف إلى Google Calendar</a>}
          {!isPast && <button className="btn" onClick={() => downloadIcs(ev)}>ملف تقويم (.ics)</button>}
          <a className="btn" href={share} target="_blank" rel="noopener">شارك عبر واتساب</a>
          <button className="btn" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? "تم النسخ ✓" : "نسخ الرابط"}</button>
        </div>

        <footer className="sheet__foot">
          <span>المصدر: {ev.sources.map((s, i) => <span key={s.url}>{i > 0 && "، "}<a href={s.url} target="_blank" rel="noopener">{s.name}</a></span>)}</span>
          <span>آخر تحقّق {relative(ev.last_checked)}</span>
        </footer>
      </article>
    </dialog>
  );
}
