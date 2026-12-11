import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Mark from "./components/Mark";
import { ScrollArea } from "./components/ScrollArea";
import { EventCard, WeekStrip } from "./components/EventCard";
import { EventSheet } from "./components/EventSheet";
import { FilterPanel, panelLabel } from "./components/FilterPanel";
import { ContactForm, SubscribeForm, SuggestForm } from "./components/Forms";
import { MAJORS, MajorPicker } from "./components/MajorPicker";
import { Modal } from "./components/Modal";
import { IgCard, IgIcon, IgLink } from "./components/Instagram";
import { applyFilters, countBy, fieldsOf, groupEvents, isNew, readFilters, writeFilters } from "./lib/filter";
import { daysUntil, relative } from "./lib/format";
import { useI18n } from "./lib/i18n";
import { CITY, FIELD_ICON, FIELD_SHORT, TYPE, UNI } from "./lib/labels";
import { store } from "./lib/prefs";
import { safeId, safeUrl } from "./lib/safe";
import { track } from "./lib/track";
import { EMPTY_FILTERS, PANEL_KEYS, type Filters, type Meta, type SharikEvent } from "./lib/types";

const BASE = import.meta.env.BASE_URL;
// The admin dashboard loads only when #/admin is opened, so visitors never download it.
const Admin = lazy(() => import("./admin/Admin"));
type Route = { name: "home" } | { name: "event"; id: string } | { name: "alerts" | "suggest" | "contact" | "major" | "filters" | "menu" | "admin" };

function readRoute(): Route {
  const h = location.hash.replace(/^#\/?/, "");
  const ev = h.match(/^e\/([^/?#]+)/);
  const id = ev && safeId(ev[1]);
  if (id) return { name: "event", id };
  if (["alerts", "suggest", "contact", "major", "filters", "menu", "admin"].includes(h)) return { name: h as "alerts" };
  return { name: "home" };
}

/** The saved major, if it is one Sharik knows (storage can hold anything). */
const savedMajor = () => {
  const m = store.get("major");
  return m && MAJORS.includes(m) ? m : "";
};

function Logo() {
  const { lang } = useI18n();
  return (
    <a className="logo" href={BASE + (lang === "en" ? "?lang=en" : "")} aria-label="Sharik">
      <Mark size={32} />
      <span className="logo__word">{lang === "ar" ? "شارك" : "Sharik"}</span>
    </a>
  );
}

export default function App() {
  const { lang, setLang, t } = useI18n();
  const [events, setEvents] = useState<SharikEvent[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState(false);
  const [major, setMajor] = useState(savedMajor);
  const [filters, setFilters] = useState<Filters>(() => {
    const fromUrl = readFilters(location.search);
    return { ...EMPTY_FILTERS, field: Object.keys(fromUrl).length ? "" : savedMajor(), ...fromUrl };
  });
  const [route, setRoute] = useState<Route>(readRoute);
  // First visit only: ask for the major. Not tied to the address bar, so a reload or a leftover #link can't bring it back.
  const [welcome, setWelcome] = useState(() => !savedMajor() && !store.get("welcomed") && readRoute().name === "home" && !location.search.replace(/[?&]lang=\w+/, ""));
  const pushed = useRef(false);

  useEffect(() => {
    fetch(`${BASE}data/events.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        if (!d || !Array.isArray(d.events) || typeof d.meta !== "object") throw new Error("bad data");
        setEvents(d.events.filter((e: SharikEvent) => e && safeId(e.id) && typeof e.title === "string" && typeof e.start === "string" && Array.isArray(e.fields)));
        setMeta(d.meta);
      })
      .catch(() => setError(true));
  }, []);

  const urlState = useRef("");
  urlState.current = writeFilters(filters, lang);
  useEffect(() => {
    history.replaceState(null, "", location.pathname + urlState.current + location.hash);
  }, [filters, lang]);
  useEffect(() => {
    // Back/forward between entries fires hashchange (hash only) or popstate (query changed too): handle both.
    const onNav = () => {
      const r = readRoute();
      if (r.name === "home") pushed.current = false;
      setRoute(r);
      if (location.search !== urlState.current) history.replaceState(null, "", location.pathname + urlState.current + location.hash);
    };
    window.addEventListener("hashchange", onNav);
    window.addEventListener("popstate", onNav);
    return () => {
      window.removeEventListener("hashchange", onNav);
      window.removeEventListener("popstate", onNav);
    };
  }, []);

  const go = (name: string) => {
    pushed.current = true;
    location.hash = "/" + name;
  };
  const closeModal = useCallback(() => {
    // Opened by a tap inside the site: step back, so the phone's back button and × behave the same.
    // Opened from a shared link: just drop the hash.
    if (pushed.current) {
      pushed.current = false;
      history.back();
    } else {
      history.replaceState(null, "", location.pathname + location.search);
      setRoute({ name: "home" });
    }
  }, []);

  const set = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const pickMajor = (f: string) => {
    track("major", f || "all");
    store.set("major", f || null);
    store.set("welcomed", "1");
    setMajor(f);
    set({ field: f });
    if (welcome) setWelcome(false);
    else closeModal();
  };
  const dismissWelcome = () => {
    store.set("welcomed", "1");
    if (welcome) setWelcome(false);
    else closeModal();
  };

  const results = useMemo(() => applyFilters(events, filters), [events, filters]);
  const newCount = useMemo(() => events.filter((e) => isNew(e)).length, [events]);
  const fieldCounts = useMemo(() => countBy(events, filters, "field", fieldsOf), [events, filters]);
  const allFieldCounts = useMemo(() => countBy(events, EMPTY_FILTERS, "field", (e) => e.fields), [events]);
  const chips = useMemo(() => {
    const shown = MAJORS.filter((f) => (fieldCounts[f] ?? 0) > 0 || f === major || f === filters.field);
    return major ? [major, ...shown.filter((f) => f !== major)] : shown;
  }, [fieldCounts, major, filters.field]);

  const showWeek = !filters.archive && filters.when !== "week";
  const week = useMemo(() => (showWeek ? results.filter((e) => e.status !== "past" && daysUntil(e.start) <= 7) : []), [results, showWeek]);
  const rest = useMemo(() => (week.length ? results.filter((e) => !week.includes(e)) : results), [results, week]);
  const groups = useMemo(() => groupEvents(rest, filters.archive, lang, t), [rest, filters.archive, lang, t]);
  const activePanel = PANEL_KEYS.filter((k) => filters[k]);

  // ---- anonymous usage counts for the admin dashboard (lib/track.ts)
  const openedId = route.name === "event" ? route.id : "";
  useEffect(() => {
    if (openedId) track("open", openedId);
  }, [openedId]);
  const lastFilters = useRef(filters);
  useEffect(() => {
    const before = lastFilters.current;
    lastFilters.current = filters;
    for (const k of PANEL_KEYS) if (filters[k] && filters[k] !== before[k]) track("filter", `${k}=${filters[k]}`);
    if (filters.field && filters.field !== before.field) track("filter", `field=${filters.field}`);
  }, [filters]);
  // Searches and filter choices that found nothing: a to-do list of missing events. Counted once typing settles.
  const loaded = meta !== null;
  const empty = loaded && results.length === 0;
  useEffect(() => {
    const q = filters.q.trim().toLowerCase();
    const combo = PANEL_KEYS.filter((k) => filters[k]).map((k) => `${k}=${filters[k]}`).concat(filters.field ? [`field=${filters.field}`] : []).join(",");
    if (!loaded || (!q && !combo)) return;
    const id = window.setTimeout(() => {
      if (q.length >= 2) track("search", q);
      if (empty) track("nores", q.length >= 2 ? "q:" + q : "f:" + combo);
    }, 1500);
    return () => window.clearTimeout(id);
  }, [filters, loaded, empty]);
  const openEvent = route.name === "event" ? events.find((e) => e.id === route.id) : undefined;
  const panelValue = (k: (typeof PANEL_KEYS)[number]) => {
    const v = String(filters[k]);
    if (k === "city") return CITY[lang][v];
    if (k === "university") return UNI[lang][v];
    if (k === "type") return TYPE[lang][v];
    if (k === "when") return t(v as "week");
    if (k === "price" || k === "sector") return t(v as "free");
    return v;
  };
  if (route.name === "admin") {
    return (
      <Suspense fallback={<div className="adm adm--loading" />}>
        <Admin events={events} onClose={closeModal} />
      </Suspense>
    );
  }

  let idx = 0;

  const panel = <FilterPanel events={events} filters={filters} set={set} organizations={meta?.organizations ?? []} />;

  return (
    <>
      <header className="top">
        <div className="wrap top__in">
          <Logo />
          <span className="spacer" />
          <IgLink spot="header" className="topbtn topbtn--icon topbtn--ig" label={t("igTitle")}><IgIcon /></IgLink>
          <button className="topbtn" onClick={() => { track("lang", lang === "ar" ? "en" : "ar"); setLang(lang === "ar" ? "en" : "ar"); }} lang={lang === "ar" ? "en" : "ar"}>{t("langName")}</button>
          <button className="topbtn topbtn--icon" onClick={() => go("menu")} aria-label={t("menu")}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </div>
      </header>

      <section className="hero wrap">
        <h1 className="hero__title">{t("tagline")}</h1>
        {meta && (
          <p className="hero__live"><i aria-hidden="true" />{t("updated", { h: meta.refresh_hours, ago: relative(meta.generated_at, t) })}{newCount > 0 && <span className="hero__new"> · {t("newCount", { n: newCount })}</span>}</p>
        )}
        <label className="search">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input type="search" placeholder={t("search")} value={filters.q} onChange={(e) => set({ q: e.target.value })} aria-label={t("search")} />
        </label>
      </section>

      <div className="toolbar">
        <div className="wrap toolbar__in">
          <button className={"fbtn" + (activePanel.length ? " fbtn--on" : "")} onClick={() => go("filters")}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            {t("filters")}{activePanel.length > 0 && <b>{activePanel.length}</b>}
          </button>
          <div className="rail" role="group" aria-label={t("myMajor")}>
            <button className={"chip" + (!filters.field ? " chip--on" : "")} onClick={() => set({ field: "" })}>{t("all")}</button>
            {chips.map((f) => (
              <button key={f} className={"chip" + (filters.field === f ? " chip--on" : "") + (f === major ? " chip--mine" : "")} onClick={() => set({ field: filters.field === f ? "" : f })}>
                <span aria-hidden="true">{f === major ? "★" : FIELD_ICON[f]}</span>{FIELD_SHORT[lang][f]}<small>{fieldCounts[f] ?? 0}</small>
              </button>
            ))}
            <button className="chip chip--ghost" onClick={() => go("major")}>{major ? "✎ " + t("myMajor") : "＋ " + t("pickMajor")}</button>
          </div>
        </div>
      </div>

      <div className="wrap layout">
        <aside className="side" aria-label={t("filters")}><ScrollArea className="side__vp">{panel}</ScrollArea></aside>

        <main className="results" aria-live="polite">
          {activePanel.length > 0 && (
            <div className="active">
              {activePanel.map((k) => (
                <button key={k} className="active__pill" onClick={() => set({ [k]: "" } as Partial<Filters>)} aria-label={`${t(panelLabel(k))}: ${panelValue(k)} ×`}>
                  {panelValue(k)} <span aria-hidden="true">×</span>
                </button>
              ))}
              <button className="linkbtn" onClick={() => setFilters({ ...EMPTY_FILTERS, field: filters.field, q: filters.q })}>{t("clear")}</button>
            </div>
          )}

          {error && <p className="empty">{t("loadError")}</p>}
          {!meta && !error && <div className="skeleton" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div key={i} />)}</div>}
          {meta && results.length === 0 && (
            <div className="empty">
              <p className="empty__title">{filters.organizer && !filters.archive ? t("emptyOrg") : t("emptyTitle")}</p>
              <p className="muted">{t("emptyHint")}</p>
              <div className="empty__acts">
                <button className="btn" onClick={() => setFilters({ ...EMPTY_FILTERS, archive: filters.archive })}>{t("clear")}</button>
                <button className="btn btn--primary" onClick={() => go("alerts")}>{t("alertsCta")}</button>
              </div>
            </div>
          )}

          <WeekStrip events={week} onOpen={(id) => go("e/" + id)} />
          {groups.map((g) => (
            <section key={g.key} className="group">
              <h2 className="group__title">{g.label}<small>{g.events.length}</small></h2>
              <ol className="list">{g.events.map((ev) => <EventCard key={ev.id} ev={ev} index={idx++} onOpen={(id) => go("e/" + id)} />)}</ol>
            </section>
          ))}

          {meta && (
            <section className="cta">
              <div>
                <h2>{t("alertsTitle")}</h2>
                <p>{t("alertsText")}</p>
              </div>
              <button className="btn btn--light" onClick={() => go("alerts")}>{t("alertsCta")}</button>
            </section>
          )}
          {meta && <IgCard />}
        </main>
      </div>

      <section id="how" className="how">
        <div className="wrap">
          <details>
            <summary><span>{t("how")}</span><b>{t("howTitle")}</b></summary>
            <ol className="steps">
              <li>{t("how1")}</li>
              <li>{t("how2")}</li>
              <li>{t("how3")}</li>
              <li>{t("how4")}</li>
            </ol>
            {meta && (
              <div className="sources">
                <h3>{t("sources")} <small>{meta.sources.length}</small></h3>
                <ul>
                  {meta.sources.map((s) => (
                    <li key={s.id}>
                      <span className={"dot" + (s.ok === false ? " dot--bad" : "")} title={s.ok === false ? t("sourceDown") : ""} />
                      {safeUrl(s.url) ? <a href={safeUrl(s.url)!} target="_blank" rel="noopener noreferrer" onClick={() => track("source", s.id)}>{s.name}</a> : <span>{s.name}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </details>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap foot__in">
          <Logo />
          <nav className="foot__nav">
            <a href="#/alerts">{t("alertsCta")}</a>
            <a href="#/suggest">{t("suggest")}</a>
            <a href="#/contact">{t("contact")}</a>
            <a href="#how">{t("how")}</a>
            <IgLink spot="footer" className="foot__ig"><IgIcon size={16} /> <bdi dir="ltr">@sharik.jo</bdi></IgLink>
          </nav>
          <p className="muted foot__note">{t("disclaimer")}</p>
        </div>
      </footer>

      {route.name === "event" && openEvent && <EventSheet ev={openEvent} onClose={closeModal} />}
      {route.name === "filters" && (
        <Modal onClose={closeModal} label={t("filters")} footer={
          <div className="fp__actions">
            <button className="btn" onClick={() => setFilters({ ...EMPTY_FILTERS, field: filters.field, q: filters.q })}>{t("clear")}</button>
            <button className="btn btn--primary" onClick={closeModal}>{t("showN", { n: results.length })}</button>
          </div>
        }>
          <h2 className="fp__title">{t("filters")}</h2>
          {panel}
        </Modal>
      )}
      {(welcome || route.name === "major") && <MajorPicker current={major} counts={allFieldCounts} onPick={pickMajor} onClose={dismissWelcome} />}
      {route.name === "alerts" && <SubscribeForm major={major} onClose={closeModal} />}
      {route.name === "suggest" && <SuggestForm onClose={closeModal} />}
      {route.name === "contact" && <ContactForm onClose={closeModal} />}
      {route.name === "menu" && (
        <Modal onClose={closeModal} label={t("menu")} variant="side">
          <nav className="menu">
            <Logo />
            <a href="#/major">★ {t("myMajor")}{major && <small>{FIELD_SHORT[lang][major]}</small>}</a>
            <a href="#/alerts">{t("alertsCta")}</a>
            <a href="#/suggest">{t("suggest")}</a>
            <a href="#/contact">{t("contact")}</a>
            <a href="#how">{t("how")}</a>
            <IgLink spot="menu"><span className="menu__ig"><IgIcon size={18} /> {t("instagram")}</span><small dir="ltr">@sharik.jo</small></IgLink>
            <button onClick={() => { track("lang", lang === "ar" ? "en" : "ar"); setLang(lang === "ar" ? "en" : "ar"); closeModal(); }}>{t("langName")}</button>
          </nav>
        </Modal>
      )}
    </>
  );
}
