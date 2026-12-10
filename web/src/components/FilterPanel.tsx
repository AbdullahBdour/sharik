import { ScrollArea } from "./ScrollArea";
import { useMemo, useState } from "react";
import { countBy, placeOf } from "../lib/filter";
import { useI18n, type Key } from "../lib/i18n";
import { CITY, CITY_ORDER, ORG_TYPE, TYPE, UNI } from "../lib/labels";
import type { Filters, Organization, SharikEvent } from "../lib/types";

interface Props {
  events: SharikEvent[];
  filters: Filters;
  set: (patch: Partial<Filters>) => void;
  organizations: Organization[];
}

function Seg<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v || "any"} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

function Section({ title, children, active }: { title: string; children: React.ReactNode; active?: boolean }) {
  return (
    <section className={"fp__sec" + (active ? " fp__sec--on" : "")}>
      <h3 className="fp__h">{title}</h3>
      {children}
    </section>
  );
}

/** Tappable option with a count. Options with nothing to show stay visible (and selectable), just quieter. */
function Opt({ on, label, count, onClick, note }: { on: boolean; label: string; count?: number; onClick: () => void; note?: string }) {
  return (
    <button className={"opt" + (on ? " opt--on" : "") + (!count && !on ? " opt--zero" : "")} aria-pressed={on} onClick={onClick}>
      <span className="opt__label">{label}{note && <small>{note}</small>}</span>
      <span className="opt__n">{count ?? 0}</span>
    </button>
  );
}

export function FilterPanel({ events, filters: f, set, organizations }: Props) {
  const { lang, t } = useI18n();
  const [orgQuery, setOrgQuery] = useState("");
  const toggle = <K extends keyof Filters>(k: K, v: Filters[K]) => set({ [k]: f[k] === v ? "" : v } as Partial<Filters>);

  const counts = useMemo(() => ({
    city: countBy(events, f, "city", (e) => [placeOf(e)]),
    university: countBy(events, f, "university", (e) => [e.university]),
    organizer: countBy(events, f, "organizer", (e) => [e.organizer]),
    type: countBy(events, f, "type", (e) => [e.event_type]),
  }), [events, f]);

  // Every university the site knows, those with events first; every organization Sharik follows, likewise.
  const unis = useMemo(() => Object.keys(UNI[lang]).sort((a, b) => (counts.university[b] ?? 0) - (counts.university[a] ?? 0) || UNI[lang][a].localeCompare(UNI[lang][b], lang)), [counts.university, lang]);
  const orgs = useMemo(() => {
    const all = new Map(organizations.map((o) => [o.name, o]));
    for (const e of events) if (e.organizer && !all.has(e.organizer)) all.set(e.organizer, { name: e.organizer, type: e.organizer_type, gov: e.is_government, upcoming: 0 });
    const q = orgQuery.trim().toLowerCase();
    return [...all.values()]
      .filter((o) => !q || o.name.toLowerCase().includes(q))
      .sort((a, b) => (counts.organizer[b.name] ?? 0) - (counts.organizer[a.name] ?? 0) || a.name.localeCompare(b.name, lang));
  }, [organizations, events, orgQuery, counts.organizer, lang]);
  const types = Object.keys(TYPE[lang]).filter((k) => k !== "other");

  return (
    <div className="fp">
      <Seg label={t("upcoming")} value={f.archive ? "1" : ""} options={[["", t("upcoming")], ["1", t("ended")]]} onChange={(v) => set({ archive: v === "1", when: "" })} />

      {!f.archive && (
        <Section title={t("when")} active={!!f.when}>
          <Seg label={t("when")} value={f.when} options={[["", t("anytime")], ["week", t("week")], ["month", t("month")]]} onChange={(v) => set({ when: v })} />
        </Section>
      )}

      <Section title={t("city")} active={!!f.city}>
        <div className="opts opts--grid">
          {CITY_ORDER.map((c) => <Opt key={c} on={f.city === c} label={CITY[lang][c]} count={counts.city[c]} onClick={() => toggle("city", c)} />)}
        </div>
      </Section>

      <Section title={t("type")} active={!!f.type}>
        <div className="opts opts--grid">
          {types.map((k) => <Opt key={k} on={f.type === k} label={TYPE[lang][k]} count={counts.type[k]} onClick={() => toggle("type", k)} />)}
        </div>
      </Section>

      <Section title={t("university")} active={!!f.university}>
        <ScrollArea className="opts opts--list">
          {unis.map((u) => <Opt key={u} on={f.university === u} label={UNI[lang][u]} count={counts.university[u]} onClick={() => toggle("university", u)} />)}
        </ScrollArea>
      </Section>

      <Section title={t("organizer")} active={!!f.organizer}>
        <input className="fp__find" type="search" value={orgQuery} onChange={(e) => setOrgQuery(e.target.value)} placeholder={t("findOrganizer")} aria-label={t("findOrganizer")} />
        <ScrollArea className="opts opts--list">
          {orgs.map((o) => (
            <Opt key={o.name} on={f.organizer === o.name} label={o.name} count={counts.organizer[o.name]} note={ORG_TYPE[lang][o.type] ?? ORG_TYPE[lang].other} onClick={() => toggle("organizer", o.name)} />
          ))}
        </ScrollArea>
      </Section>

      <Section title={t("price")} active={!!f.price}>
        <Seg label={t("price")} value={f.price} options={[["", t("all")], ["free", t("free")], ["paid", t("paid")]]} onChange={(v) => set({ price: v })} />
      </Section>

      <Section title={t("sector")} active={!!f.sector}>
        <Seg label={t("sector")} value={f.sector} options={[["", t("all")], ["gov", t("gov")], ["nongov", t("nongov")]]} onChange={(v) => set({ sector: v })} />
      </Section>
    </div>
  );
}

export const panelLabel = (k: string): Key => (({ when: "when", city: "city", university: "university", organizer: "organizer", type: "type", price: "price", sector: "sector" }) as Record<string, Key>)[k];
