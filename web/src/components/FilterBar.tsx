import { CITY, FIELD, TYPE } from "../lib/labels";
import type { Filters } from "../lib/types";

interface Props {
  filters: Filters;
  set: (patch: Partial<Filters>) => void;
  reset: () => void;
  organizers: string[];
  cities: string[];
  types: string[];
  count: number;
  active: number;
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className={"select" + (value ? " select--on" : "")}>
      <span className="select__label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </label>
  );
}

export function FilterBar({ filters: f, set, reset, organizers, cities, types, count, active }: Props) {
  return (
    <div className="filters" role="search">
      <div className="filters__row">
        <Select label="المدينة" value={f.city} onChange={(v) => set({ city: v })}>
          <option value="">كل المدن</option>
          {cities.map((c) => <option key={c} value={c}>{CITY[c] ?? c}</option>)}
        </Select>
        <Select label="الجهة المنظمة" value={f.organizer} onChange={(v) => set({ organizer: v })}>
          <option value="">كل الجهات</option>
          {organizers.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
        <Select label="القطاع" value={f.sector} onChange={(v) => set({ sector: v as Filters["sector"] })}>
          <option value="">حكومي وغير حكومي</option>
          <option value="gov">حكومي</option>
          <option value="nongov">غير حكومي</option>
        </Select>
        <Select label="الرسوم" value={f.price} onChange={(v) => set({ price: v as Filters["price"] })}>
          <option value="">مجانية ومدفوعة</option>
          <option value="free">مجانية</option>
          <option value="paid">مدفوعة</option>
        </Select>
        <Select label="النوع" value={f.type} onChange={(v) => set({ type: v })}>
          <option value="">كل الأنواع</option>
          {types.map((t) => <option key={t} value={t}>{TYPE[t] ?? t}</option>)}
        </Select>
        {!f.archive && (
          <Select label="الموعد" value={f.when} onChange={(v) => set({ when: v as Filters["when"] })}>
            <option value="">أي وقت</option>
            <option value="week">خلال أسبوع</option>
            <option value="month">خلال شهر</option>
          </Select>
        )}
      </div>
      <div className="filters__status">
        <span className="filters__count"><b>{count}</b> {count === 1 ? "فعالية" : "فعالية"}</span>
        {active > 0 && <button className="linkbtn" onClick={reset}>مسح الفلاتر ({active})</button>}
        <span className="spacer" />
        <div className="seg" role="tablist" aria-label="عرض">
          <button role="tab" aria-selected={!f.archive} className={!f.archive ? "on" : ""} onClick={() => set({ archive: false })}>القادمة</button>
          <button role="tab" aria-selected={f.archive} className={f.archive ? "on" : ""} onClick={() => set({ archive: true, when: "" })}>المنتهية</button>
        </div>
      </div>
    </div>
  );
}

export function FieldChips({ value, onChange, fields }: { value: string; onChange: (v: string) => void; fields: string[] }) {
  return (
    <div className="chips" role="group" aria-label="المجال">
      <button className={"chip" + (!value ? " chip--on" : "")} onClick={() => onChange("")}>كل المجالات</button>
      {fields.map((f) => (
        <button key={f} className={"chip" + (value === f ? " chip--on" : "")} onClick={() => onChange(value === f ? "" : f)}>{FIELD[f] ?? f}</button>
      ))}
    </div>
  );
}
