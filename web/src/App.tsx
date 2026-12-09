import { useCallback, useEffect, useMemo, useState } from "react";
import { EventCard } from "./components/EventCard";
import { EventSheet } from "./components/EventSheet";
import { FieldChips, FilterBar } from "./components/FilterBar";
import { applyFilters, groupEvents, readFilters, writeFilters } from "./lib/filter";
import { relative } from "./lib/format";
import { FIELD } from "./lib/labels";
import { EMPTY_FILTERS, type Filters, type Meta, type SharikEvent } from "./lib/types";

const BASE = import.meta.env.BASE_URL;

function Logo() {
  return (
    <a className="logo" href={BASE} aria-label="شارك — الصفحة الرئيسية">
      <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
        <rect x="1" y="1" width="38" height="38" rx="10" fill="var(--ink)" />
        <rect x="9" y="11" width="22" height="4" rx="2" fill="var(--paper)" />
        <rect x="9" y="18" width="22" height="4" rx="2" fill="var(--paper)" opacity=".55" />
        <rect x="9" y="25" width="14" height="4" rx="2" fill="var(--olive)" />
        <path d="M31 22 l-6 6 h6z" fill="var(--rose)" />
      </svg>
      <span className="logo__word">شارك</span>
    </a>
  );
}

function RefreshPill({ meta }: { meta: Meta | null }) {
  if (!meta) return null;
  return (
    <div className="refresh" title={`آخر تحديث: ${new Date(meta.generated_at).toLocaleString("ar-JO-u-nu-latn")}`}>
      <span className="refresh__dot" aria-hidden="true" />
      <span>يتحدّث تلقائياً كل {meta.refresh_hours} ساعات</span>
      <span className="refresh__sep" aria-hidden="true">·</span>
      <span className="muted">آخر تحديث {relative(meta.generated_at)}</span>
    </div>
  );
}

export default function App() {
  const [events, setEvents] = useState<SharikEvent[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => ({ ...EMPTY_FILTERS, ...readFilters(location.search) }));
  const [openId, setOpenId] = useState<string | null>(() => location.hash.match(/^#\/e\/(\w+)/)?.[1] ?? null);

  useEffect(() => {
    fetch(`${BASE}data/events.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        setEvents(d.events);
        setMeta(d.meta);
      })
      .catch(() => setError(true));
  }, []);

  // Keep filters in the URL so a filtered view can be shared.
  useEffect(() => {
    history.replaceState(null, "", location.pathname + writeFilters(filters) + location.hash);
  }, [filters]);
  useEffect(() => {
    const onHash = () => setOpenId(location.hash.match(/^#\/e\/(\w+)/)?.[1] ?? null);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const set = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const open = (id: string) => (location.hash = `/e/${id}`);
  const close = () => {
    history.pushState(null, "", location.pathname + location.search);
    setOpenId(null);
  };

  const pool = useMemo(() => events.filter((e) => (filters.archive ? e.status === "past" : e.status !== "past")), [events, filters.archive]);
  const facets = useMemo(() => {
    const uniq = (xs: (string | null)[]) => [...new Set(xs.filter(Boolean) as string[])];
    return {
      organizers: uniq(pool.map((e) => e.organizer)).sort((a, b) => a.localeCompare(b, "ar")),
      cities: uniq(pool.map((e) => e.city)),
      types: uniq(pool.map((e) => e.event_type)),
      fields: Object.keys(FIELD).filter((f) => f !== "other" && pool.some((e) => e.fields.includes(f))),
    };
  }, [pool]);
  const results = useMemo(() => applyFilters(events, filters), [events, filters]);
  const groups = useMemo(() => groupEvents(results, filters.archive), [results, filters.archive]);
  const active = (["city", "organizer", "sector", "price", "type", "when", "field", "q"] as const).filter((k) => filters[k]).length;
  const openEvent = openId ? events.find((e) => e.id === openId) : undefined;
  const feedBase = new URL(`${BASE}data/feeds/`, location.href).href;
  let idx = 0;

  return (
    <>
      <header className="top">
        <div className="wrap top__inner">
          <Logo />
          <nav className="top__nav">
            <a href="#how">كيف يعمل</a>
            <a href="#subscribe">اشترك بالتقويم</a>
          </nav>
          <RefreshPill meta={meta} />
        </div>
      </header>

      <main>
        <section className="hero wrap">
          <p className="hero__kicker">دليل الفعاليات المهنية في الأردن</p>
          <h1 className="hero__title">كل هاكاثون ومؤتمر وورشة في الأردن، <em>بمكان واحد.</em></h1>
          <p className="hero__lede">
            شارك يجمع الفعاليات تلقائياً من الوزارات والجامعات ومجتمعات التقنية والشركات، ويتحقق منها قبل نشرها.
            {meta && <> حالياً <b>{meta.counts.upcoming}</b> فعالية قادمة من <b>{meta.sources.length}</b> مصدراً.</>}
          </p>
          <label className="search">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            <input type="search" placeholder="ابحث باسم الفعالية أو الجهة أو المكان…" value={filters.q} onChange={(e) => set({ q: e.target.value })} aria-label="بحث" />
          </label>
          <FieldChips value={filters.field} onChange={(v) => set({ field: v })} fields={facets.fields} />
        </section>

        <div className="bar">
          <div className="wrap">
            <FilterBar filters={filters} set={set} reset={() => setFilters({ ...EMPTY_FILTERS, archive: filters.archive })} {...facets} count={results.length} active={active} />
          </div>
        </div>

        <section className="wrap results" aria-live="polite">
          {error && <p className="empty">تعذّر تحميل الفعاليات. حاول تحديث الصفحة بعد قليل.</p>}
          {!error && meta && results.length === 0 && (
            <div className="empty">
              <p className="empty__title">{events.length === 0 ? "لا توجد فعاليات منشورة حالياً." : "لا توجد فعاليات تطابق هذه الفلاتر."}</p>
              <p className="muted">{events.length === 0 ? "يتحقق شارك من المصادر كل 6 ساعات — عُد لاحقاً." : "جرّب توسيع المدينة أو الموعد، أو امسح الفلاتر."}</p>
              {active > 0 && <button className="btn" onClick={() => setFilters({ ...EMPTY_FILTERS, archive: filters.archive })}>مسح الفلاتر</button>}
            </div>
          )}
          {!meta && !error && <div className="skeleton" aria-label="جارٍ التحميل">{[0, 1, 2].map((i) => <div key={i} />)}</div>}
          {groups.map((g) => (
            <section key={g.key} className="group">
              <h2 className="group__title"><span>{g.label}</span><small>{g.events.length}</small></h2>
              <ol className="list">
                {g.events.map((ev) => <EventCard key={ev.id} ev={ev} index={idx++} onOpen={open} />)}
              </ol>
            </section>
          ))}
        </section>

        <section id="how" className="how">
          <div className="wrap how__grid">
            <div>
              <p className="hero__kicker">كيف يعمل شارك</p>
              <h2 className="how__title">آلي بالكامل، ودقيق قبل أن يكون شاملاً.</h2>
            </div>
            <ol className="steps">
              <li><b>يجمع</b> كل 6 ساعات من صفحات الجهات وتقاويمها الرسمية.</li>
              <li><b>يقرأ</b> البيانات المنظّمة أولاً، ويستخدم الذكاء الاصطناعي لقراءة الإعلانات والبوسترات.</li>
              <li><b>يتحقق</b>: لا ينشر فعالية دون تاريخ ومكان واضحين في الأردن، ويدمج المكرر من أكثر من مصدر.</li>
              <li><b>يتابع</b>: يحدّث المواعيد المتغيّرة، ويُخفي ما ألغي أو حُذف من مصدره، ويؤرشف ما انتهى.</li>
            </ol>
          </div>
          {meta && (
            <div className="wrap sources">
              <h3>المصادر الحالية</h3>
              <ul>
                {meta.sources.map((s) => (
                  <li key={s.id}>
                    <span className={"dot" + (s.ok === false ? " dot--bad" : "")} aria-label={s.ok === false ? "تعذّر الوصول في آخر تحديث" : "يعمل"} />
                    <a href={s.url} target="_blank" rel="noopener">{s.name}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section id="subscribe" className="wrap subscribe">
          <div>
            <h2>لا تفوّت أي فعالية</h2>
            <p className="muted">اشترك بتقويم شارك في Google Calendar أو iPhone، وستظهر الفعاليات الجديدة عندك تلقائياً.</p>
          </div>
          <div className="feeds">
            {["all", "tech", "ai", "business", "cyber", "design", "marketing"].map((f) => (
              <button key={f} className="feed" onClick={() => navigator.clipboard.writeText(`${feedBase}${f}.ics`)} title="انسخ رابط التقويم ثم أضفه في Google Calendar ← من رابط">
                <span>{f === "all" ? "كل الفعاليات" : FIELD[f]}</span>
                <small>نسخ رابط التقويم</small>
              </button>
            ))}
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap foot__inner">
          <Logo />
          <p className="muted">شارك يعرض الفعاليات كما نشرتها جهاتها، مع رابط للمصدر الأصلي. تأكد من التفاصيل قبل التسجيل.</p>
        </div>
      </footer>

      {openEvent && <EventSheet ev={openEvent} onClose={close} />}
    </>
  );
}
