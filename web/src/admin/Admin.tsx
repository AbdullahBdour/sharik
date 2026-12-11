import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import Mark from "../components/Mark";
import { fetchStats, type Stats } from "../lib/api";
import { FIELD_SHORT, CITY, TYPE, UNI } from "../lib/labels";
import { isNoTrack, setNoTrack } from "../lib/track";
import type { SharikEvent } from "../lib/types";
import { MAJORS } from "../components/MajorPicker";
import "./admin.css";

/**
 * Sharik admin dashboard (#/admin). Loaded only when opened. The password never leaves this tab's session
 * storage and is checked by the Apps Script backend, which holds all the numbers.
 */

const KEY = "sharik.admin";
const RANGES: [number, string][] = [[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "12 months"]];
const nf = new Intl.NumberFormat("en");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) + "%" : "—");

const getKey = () => {
  try {
    return sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
const putKey = (k: string) => {
  try {
    if (k) sessionStorage.setItem(KEY, k);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* fine */
  }
};

const ERRORS: Record<string, string> = {
  key: "Wrong password.",
  locked: "Too many wrong tries. Wait 15 minutes.",
  no_key: "No admin password is set yet. Add the ADMIN_KEY script property in Apps Script (see backend/README.md).",
  not_ready: "The backend isn't connected (BACKEND_URL in web/src/config.ts).",
  network: "Couldn't reach the backend. Check your connection.",
};

const regionName = (() => {
  try {
    const d = new Intl.DisplayNames(["en"], { type: "region" });
    return (c: string) => (c === "XX" ? "Unknown" : d.of(c) ?? c);
  } catch {
    return (c: string) => c;
  }
})();
const flag = (c: string) => (/^[A-Z]{2}$/.test(c) && c !== "XX" ? String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0))) : "🌐");

const REF_NAMES: Record<string, string> = { direct: "Direct / typed / apps", instagram: "Instagram", facebook: "Facebook", x: "X (Twitter)", linkedin: "LinkedIn", whatsapp: "WhatsApp", google: "Google", bing: "Bing", github: "GitHub" };
const DEVICE: Record<string, string> = { phone: "📱 Phone", tablet: "📲 Tablet", desktop: "💻 Desktop" };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function filterLabel(kv: string): string {
  const [k, v] = kv.split("=");
  const name = { city: "City", university: "University", organizer: "Organizer", type: "Type", price: "Fees", sector: "Sector", when: "When", field: "Major" }[k] ?? k;
  const val = k === "city" ? CITY.en[v] : k === "university" ? UNI.en[v] : k === "type" ? TYPE.en[v] : k === "field" ? FIELD_SHORT.en[v] : v;
  return `${name}: ${val ?? v}`;
}

function csv(name: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------------------ small building blocks

function Card({ title, note, children, wide, action }: { title: string; note?: string; children: ReactNode; wide?: boolean; action?: ReactNode }) {
  return (
    <section className={"adm-card" + (wide ? " adm-card--wide" : "")}>
      <header className="adm-card__head">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="adm-kpi">
      <span>{label}</span>
      <b>{typeof value === "number" ? nf.format(value) : value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

/** Ranked horizontal bars: one hue, value labels in text color, label on its own line so long names never clip. */
function BarList({ rows, empty = "No data yet.", limit = 10 }: { rows: [string, number, string?][]; empty?: string; limit?: number }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="adm-empty">{empty}</p>;
  const max = Math.max(...rows.map((r) => r[1]));
  const total = rows.reduce((s, r) => s + r[1], 0);
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <>
      <ol className="adm-bars">
        {shown.map(([label, n, hint]) => (
          <li key={label} title={`${label}: ${nf.format(n)} (${pct(n, total)})`}>
            <div className="adm-bars__row">
              <span className="adm-bars__label"><bdi>{label}</bdi>{hint && <small> {hint}</small>}</span>
              <span className="adm-bars__n">{nf.format(n)} <small>{pct(n, total)}</small></span>
            </div>
            <i style={{ width: `${Math.max(2, (n / max) * 100)}%` }} />
          </li>
        ))}
      </ol>
      {rows.length > limit && <button className="adm-more" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${rows.length}`}</button>}
    </>
  );
}

/** Vertical bar chart with a hover/focus tooltip on each bar. */
function Columns({ data, height = 180, labelEvery = 1, tip }: { data: { label: string; value: number }[]; height?: number; labelEvery?: number; tip: (i: number) => string[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = (() => {
    const p = Math.pow(10, Math.floor(Math.log10(max)));
    const m = max / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  })();
  const W = 1000;
  const H = height;
  const pad = { t: 10, b: 24, l: 34 };
  const bw = (W - pad.l) / data.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  return (
    <div className="adm-cols" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Bar chart" style={{ height: H }}>
        {ticks.map((t) => (
          <line key={t} x1={pad.l} x2={W} y1={y(t)} y2={y(t)} className="adm-gl" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * bw;
          const gap = Math.min(2, bw * 0.15);
          const h = Math.max(0, y(0) - y(d.value));
          return (
            <g key={i}>
              <rect className={"adm-col" + (hover === i ? " on" : "")} x={x + gap} width={Math.max(1, bw - gap * 2)} y={y(0) - h} height={h} rx={Math.min(4, bw / 4)} />
              <rect
                x={x}
                width={bw}
                y={0}
                height={H}
                fill="transparent"
                tabIndex={0}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      <div className="adm-cols__y">{ticks.map((t) => <span key={t} style={{ top: `${(y(t) / H) * 100}%` }}>{nf.format(t)}</span>)}</div>
      <div className="adm-cols__x" style={{ paddingInlineStart: `${(pad.l / W) * 100}%` }}>
        {data.map((d, i) => <span key={i}>{i % labelEvery === 0 ? d.label : ""}</span>)}
      </div>
      {hover !== null && (
        <div className="adm-tip" style={{ left: `${((pad.l + (hover + 0.5) * bw) / W) * 100}%` }}>
          {tip(hover).map((l, i) => (i === 0 ? <b key={i}>{l}</b> : <span key={i}>{l}</span>))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the page

export default function Admin({ events, onClose }: { events: SharikEvent[]; onClose: () => void }) {
  const [key, setKey] = useState(getKey);
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mine, setMine] = useState(!isNoTrack());
  const [sort, setSort] = useState<"open" | "register" | "rate" | "share">("open");

  useEffect(() => {
    document.title = "Sharik · Admin";
    document.body.classList.add("adm-body");
    return () => {
      document.body.classList.remove("adm-body");
      document.title = "شارك — كل الفعاليات المهنية في الأردن";
    };
  }, []);

  const load = useCallback(async (k: string, d: number) => {
    setLoading(true);
    const r = await fetchStats(k, d);
    setLoading(false);
    if (r.ok) {
      setStats(r);
      setError("");
      putKey(k);
      return true;
    }
    setError(ERRORS[r.error] ?? "Something went wrong (" + r.error + ").");
    if (r.error === "key" || r.error === "locked") {
      putKey("");
      setKey("");
      setStats(null);
    }
    return false;
  }, []);

  useEffect(() => {
    if (key) void load(key, days);
  }, [key, days, load]);

  const login = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const k = String(new FormData(e.currentTarget).get("key") || "");
    if (!k) return;
    if (await load(k, days)) {
      setKey(k);
      setNoTrack(true); // the admin's own visits stay out of the numbers
      setMine(false);
    }
  };
  const logout = () => {
    putKey("");
    setKey("");
    setStats(null);
  };

  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);

  const eventRows = useMemo(() => {
    if (!stats) return [];
    return Object.entries(stats.events).map(([id, c]) => {
      const ev = byId.get(id);
      const open = c.open ?? 0;
      const register = c.register ?? 0;
      return { id, title: ev?.title ?? `(removed event ${id})`, organizer: ev?.organizer ?? "", open, register, cal: (c.gcal ?? 0) + (c.ics ?? 0), share: (c.whatsapp ?? 0) + (c.copy ?? 0), rate: open ? register / open : 0 };
    }).sort((a, b) => (b[sort] as number) - (a[sort] as number) || b.open - a.open);
  }, [stats, byId, sort]);

  const organizers = useMemo(() => {
    const m = new Map<string, { open: number; register: number }>();
    for (const r of eventRows) {
      if (!r.organizer) continue;
      const o = m.get(r.organizer) ?? { open: 0, register: 0 };
      o.open += r.open;
      o.register += r.register;
      m.set(r.organizer, o);
    }
    return [...m.entries()].sort((a, b) => b[1].open + b[1].register * 3 - (a[1].open + a[1].register * 3)).map(([name, o]) => [name, o.open + o.register, `· ${o.open} opens, ${o.register} register`] as [string, number, string]);
  }, [eventRows]);

  const demand = useMemo(() => {
    if (!stats) return [];
    const supply: Record<string, number> = {};
    for (const e of events) if (e.status === "upcoming" || e.status === "postponed") for (const f of e.fields) supply[f] = (supply[f] ?? 0) + 1;
    return MAJORS.map((f) => {
      const want = (stats.majors[f] ?? 0) + (stats.filters[`field=${f}`] ?? 0);
      const have = supply[f] ?? 0;
      return { f, want, have, ratio: want / Math.max(1, have) };
    }).filter((r) => r.want || r.have).sort((a, b) => b.ratio - a.ratio);
  }, [stats, events]);

  if (!key || !stats) {
    return (
      <div className="adm adm--login" dir="ltr" lang="en">
        <form className="adm-login" onSubmit={login}>
          <Mark size={44} />
          <h1>Sharik admin</h1>
          <p>Enter the admin password to see the website's traffic.</p>
          <input name="key" type="password" autoComplete="current-password" placeholder="Admin password" aria-label="Admin password" autoFocus />
          <button className="adm-btn adm-btn--primary" disabled={loading}>{loading ? "Checking…" : "Open dashboard"}</button>
          {error && <p className="adm-error" role="alert">{error}</p>}
          <button type="button" className="adm-link" onClick={onClose}>← Back to Sharik</button>
        </form>
      </div>
    );
  }

  const s = stats;
  const t = s.totals;
  const opens = t.open ?? 0;
  const regs = t.register ?? 0;
  const span = s.days.length;
  const daily = span === 1;
  const hourData = s.hours.map((v, h) => ({ label: String(h), value: v }));

  return (
    <div className={"adm" + (loading ? " adm--busy" : "")} dir="ltr" lang="en">
      <header className="adm-top">
        <div className="adm-wrap adm-top__in">
          <span className="adm-brand"><Mark size={28} /> Sharik <small>admin</small></span>
          <span className="adm-spacer" />
          <button className="adm-btn" onClick={onClose}>View site</button>
          <button className="adm-btn" onClick={logout}>Sign out</button>
        </div>
      </header>

      <main className="adm-wrap">
        <div className="adm-filters" role="group" aria-label="Date range">
          {RANGES.map(([d, l]) => <button key={d} className={"adm-seg" + (days === d ? " on" : "")} aria-pressed={days === d} onClick={() => setDays(d)}>{l}</button>)}
          <span className="adm-spacer" />
          <label className="adm-check" title="When off, this browser's visits are not counted">
            <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setNoTrack(!e.target.checked); }} /> Count my own visits
          </label>
          <button className="adm-btn" onClick={() => void load(key, days)} disabled={loading}>{loading ? "Loading…" : "↻ Refresh"}</button>
        </div>
        <p className="adm-range">{s.from === s.to ? s.from : `${s.from} → ${s.to}`} · Amman time · {nf.format(s.rows)} recorded actions</p>

        <div className="adm-kpis">
          <Kpi label="Visitors" value={s.visitors} sub={daily ? "unique today" : "unique per day, added up"} />
          <Kpi label="Page views" value={s.views} sub={s.visitors ? `${(s.views / s.visitors).toFixed(1)} per visitor` : undefined} />
          <Kpi label="New visitors" value={s.newVisitors} sub={`${pct(s.newVisitors, s.visitors)} of visitors`} />
          <Kpi label="Events opened" value={opens} sub={s.visitors ? `${(opens / s.visitors).toFixed(1)} per visitor` : undefined} />
          <Kpi label="Register clicks" value={regs} sub={`${pct(regs, opens)} of opens`} />
          <Kpi label="Calendar adds" value={(t.gcal ?? 0) + (t.ics ?? 0)} />
          <Kpi label="Shares" value={(t.whatsapp ?? 0) + (t.copy ?? 0)} sub="WhatsApp + copied links" />
          <Kpi label="Alert sign-ups" value={t.subscribe ?? 0} sub={`${t.contact ?? 0} messages · ${t.suggest ?? 0} source tips`} />
        </div>

        <div className="adm-grid">
          {!daily && (
            <Card wide title="Visitors per day" note="Hover a bar for page views and new visitors." action={
              <button className="adm-btn adm-btn--sm" onClick={() => csv(`sharik-daily-${s.from}.csv`, [["date", "visitors", "page views", "new visitors"], ...s.days.map((d) => [d.date, d.visitors, d.views, d.newVisitors])])}>CSV</button>
            }>
              <Columns
                data={s.days.map((d) => ({ label: d.date.slice(5).replace("-", "/"), value: d.visitors }))}
                labelEvery={Math.ceil(span / 10)}
                tip={(i) => {
                  const d = s.days[i];
                  return [new Date(d.date + "T12:00:00").toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" }), `${nf.format(d.visitors)} visitors`, `${nf.format(d.views)} page views`, `${nf.format(d.newVisitors)} new`];
                }}
              />
              <details className="adm-table-toggle">
                <summary>Show as table</summary>
                <table className="adm-table">
                  <thead><tr><th>Date</th><th>Visitors</th><th>Page views</th><th>New</th></tr></thead>
                  <tbody>{[...s.days].reverse().map((d) => <tr key={d.date}><td>{d.date}</td><td>{d.visitors}</td><td>{d.views}</td><td>{d.newVisitors}</td></tr>)}</tbody>
                </table>
              </details>
            </Card>
          )}

          <Card title="Countries" note="Unique visitors per day, by country.">
            <BarList rows={Object.entries(s.countries).map(([c, n]) => [`${flag(c)} ${regionName(c)}`, n])} />
          </Card>

          <Card title="Traffic sources" note="Where visits came from. Add ?ref=name to links you share to see them here.">
            <BarList rows={Object.entries(s.refs).map(([r, n]) => [REF_NAMES[r] ?? r, n])} />
          </Card>

          <Card title="Devices">
            <BarList rows={Object.entries(s.devices).sort((a, b) => b[1] - a[1]).map(([d, n]) => [DEVICE[d] ?? d, n])} />
          </Card>

          <Card title="Site language">
            <BarList rows={Object.entries(s.langs).sort((a, b) => b[1] - a[1]).map(([l, n]) => [l === "en" ? "English" : "العربية", n])} />
          </Card>

          <Card title="Busiest hours" note="Page views by hour, Amman time. Good times to post on Instagram.">
            <Columns data={hourData} height={140} labelEvery={3} tip={(i) => [`${String(i).padStart(2, "0")}:00–${String(i).padStart(2, "0")}:59`, `${nf.format(s.hours[i])} page views`]} />
          </Card>

          <Card title="Busiest days">
            <Columns data={s.weekdays.map((v, i) => ({ label: WEEKDAYS[i], value: v }))} height={140} tip={(i) => [WEEKDAYS[i], `${nf.format(s.weekdays[i])} page views`]} />
          </Card>

          <Card wide title="Events: what people open and register for" note="Register rate = register clicks ÷ opens." action={
            <button className="adm-btn adm-btn--sm" onClick={() => csv(`sharik-events-${s.from}.csv`, [["event", "organizer", "opens", "register clicks", "register rate", "calendar adds", "shares", "id"], ...eventRows.map((r) => [r.title, r.organizer, r.open, r.register, pct(r.register, r.open), r.cal, r.share, r.id])])}>CSV</button>
          }>
            {eventRows.length ? (
              <div className="adm-scroll">
                <table className="adm-table adm-table--events">
                  <thead>
                    <tr>
                      <th>Event</th>
                      {([["open", "Opens"], ["register", "Register"], ["rate", "Rate"], ["share", "Shares"]] as const).map(([k, l]) => (
                        <th key={k} aria-sort={sort === k ? "descending" : undefined}><button onClick={() => setSort(k)}>{l}{sort === k ? " ↓" : ""}</button></th>
                      ))}
                      <th>Calendar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eventRows.slice(0, 50).map((r) => (
                      <tr key={r.id}>
                        <td><a href={`#/e/${r.id}`} dir="auto">{r.title}</a><small dir="auto">{r.organizer}</small></td>
                        <td>{r.open}</td>
                        <td>{r.register}</td>
                        <td>{pct(r.register, r.open)}</td>
                        <td>{r.share}</td>
                        <td>{r.cal}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="adm-empty">No event clicks yet.</p>}
          </Card>

          <Card title="Top organizers" note="Opens + register clicks on their events. Useful when you pitch partners.">
            <BarList rows={organizers} />
          </Card>

          <Card title="Demand vs supply by major" note="Interest (majors picked + major filter taps) against upcoming events. Top rows need more sources.">
            {demand.length ? (
              <table className="adm-table">
                <thead><tr><th>Major</th><th>Interest</th><th>Events</th><th /></tr></thead>
                <tbody>
                  {demand.slice(0, 12).map((r) => (
                    <tr key={r.f}>
                      <td>{FIELD_SHORT.en[r.f] ?? r.f}</td>
                      <td>{r.want}</td>
                      <td>{r.have}</td>
                      <td>{r.want >= 5 && r.ratio >= 3 ? <span className="adm-flag">⚠ needs events</span> : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="adm-empty">No data yet.</p>}
          </Card>

          <Card title="Searches with no results" note="What people looked for and didn't find: a to-do list of missing events.">
            <BarList rows={Object.entries(s.nores).map(([k, n]) => [k.startsWith("q:") ? `“${k.slice(2)}”` : k.slice(2).split(",").map(filterLabel).join(" + "), n, k.startsWith("q:") ? "search" : "filters"])} empty="Nothing yet: every search found something." />
          </Card>

          <Card title="Top searches">
            <BarList rows={Object.entries(s.searches).map(([k, n]) => [k, n])} />
          </Card>

          <Card title="Filters used">
            <BarList rows={Object.entries(s.filters).map(([k, n]) => [filterLabel(k), n])} />
          </Card>

          <Card title="Majors picked" note="From the first-visit question and “My major”.">
            <BarList rows={Object.entries(s.majors).map(([k, n]) => [k === "all" ? "Show all (no major)" : FIELD_SHORT.en[k] ?? k, n])} />
          </Card>

          <Card title="Source links clicked" note="Clicks on organizer and source links.">
            <BarList rows={Object.entries(s.sources).map(([k, n]) => [k, n])} />
          </Card>

          <Card title="Instagram clicks" note={`${nf.format(t.social ?? 0)} visits to @sharik.jo, by where the button sits.`}>
            <BarList rows={Object.entries(s.social ?? {}).map(([k, n]) => [({ "instagram:header": "Header icon", "instagram:card": "“Follow us” card", "instagram:footer": "Footer", "instagram:menu": "Menu" } as Record<string, string>)[k] ?? k, n])} empty="No Instagram clicks yet." />
          </Card>

          <Card title="Other clicks">
            <BarList rows={([["Switched language", t.lang ?? 0], ["Google Calendar", t.gcal ?? 0], ["Calendar file (.ics)", t.ics ?? 0], ["WhatsApp share", t.whatsapp ?? 0], ["Copied link", t.copy ?? 0], ["Contact messages", t.contact ?? 0], ["Source suggestions", t.suggest ?? 0]] as [string, number][]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1])} />
          </Card>
        </div>

        <p className="adm-foot">Counts are anonymous: no IP addresses, names or visitor IDs are stored. Browsers with Do Not Track or Global Privacy Control turned on aren't counted.</p>
      </main>
    </div>
  );
}
