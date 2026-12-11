import { useState, type FormEvent, type ReactNode } from "react";
import { send, type SendResult } from "../lib/api";
import { track } from "../lib/track";
import { useI18n } from "../lib/i18n";
import { CITY, CITY_ORDER, FIELD_SHORT } from "../lib/labels";
import { MAJORS } from "./MajorPicker";
import { Modal } from "./Modal";

type State = "idle" | "sending" | SendResult;

function useForm(action: "subscribe" | "contact" | "suggest") {
  const [state, setState] = useState<State>("idle");
  const submit = async (e: FormEvent<HTMLFormElement>, extra: Record<string, string> = {}) => {
    e.preventDefault();
    const data = Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k, v]) => [k, String(v)]));
    setState("sending");
    const r = await send(action, { ...data, ...extra });
    if (r === "ok") track(action);
    setState(r);
  };
  return { state, submit };
}

function Status({ state, done }: { state: State; done: string }) {
  const { t } = useI18n();
  if (state === "ok") return <p className="notice notice--ok" role="status">{done}</p>;
  if (state === "not_ready") return <p className="notice notice--warn" role="status">{t("notReady")}</p>;
  if (state === "error") return <p className="notice notice--bad" role="alert">{t("sendError")}</p>;
  return null;
}

function Frame({ title, text, onClose, children }: { title: string; text: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal onClose={onClose} label={title}>
      <div className="form">
        <h2 className="form__title">{title}</h2>
        <p className="muted">{text}</p>
        {children}
      </div>
    </Modal>
  );
}

/** Bots fill every field; people never see this one. */
const Honeypot = () => <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hp" aria-hidden="true" />;

function Multi({ name, options, value, onChange, allLabel }: { name: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void; allLabel: string }) {
  const flip = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="chips chips--wrap" role="group" aria-label={name}>
      <button type="button" className={"chip" + (!value.length ? " chip--on" : "")} onClick={() => onChange([])}>{allLabel}</button>
      {options.map(([k, l]) => <button type="button" key={k} className={"chip" + (value.includes(k) ? " chip--on" : "")} aria-pressed={value.includes(k)} onClick={() => flip(k)}>{l}</button>)}
    </div>
  );
}

export function SubscribeForm({ major, onClose }: { major: string; onClose: () => void }) {
  const { lang, t } = useI18n();
  const { state, submit } = useForm("subscribe");
  const [fields, setFields] = useState<string[]>(major ? [major] : []);
  const [cities, setCities] = useState<string[]>([]);
  const [days, setDays] = useState("3");
  return (
    <Frame title={t("subTitle")} text={t("subText")} onClose={onClose}>
      {state === "ok" ? <Status state={state} done={t("subDone")} /> : (
        <form onSubmit={(e) => submit(e, { fields: fields.join(","), cities: cities.join(","), days, lang })}>
          <label className="in"><span>{t("email")}</span><input name="email" type="email" required autoComplete="email" inputMode="email" dir="ltr" /></label>
          <div className="in"><span>{t("yourMajors")}</span>
            <Multi name={t("yourMajors")} options={MAJORS.map((f) => [f, FIELD_SHORT[lang][f]])} value={fields} onChange={setFields} allLabel={t("anyMajor")} /></div>
          <div className="in"><span>{t("yourCities")}</span>
            <Multi name={t("yourCities")} options={CITY_ORDER.filter((c) => c !== "online").map((c) => [c, CITY[lang][c]])} value={cities} onChange={setCities} allLabel={t("anyCity")} /></div>
          <div className="in"><span>{t("remindMe")}</span>
            <div className="seg" role="radiogroup" aria-label={t("remindMe")}>
              {["1", "3", "7"].map((d) => <button type="button" key={d} role="radio" aria-checked={days === d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{d === "1" ? `1 ${t("day1")}` : `${d} ${t("days")}`}</button>)}
            </div></div>
          <Honeypot />
          <Status state={state} done={t("subDone")} />
          <button className="btn btn--primary btn--wide" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("subscribe")}</button>
        </form>
      )}
    </Frame>
  );
}

export function SuggestForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { state, submit } = useForm("suggest");
  return (
    <Frame title={t("suggestTitle")} text={t("suggestText")} onClose={onClose}>
      {state === "ok" ? <Status state={state} done={t("thanks")} /> : (
        <form onSubmit={(e) => submit(e)}>
          <label className="in"><span>{t("link")}</span><input name="link" type="url" required placeholder="https://" dir="ltr" /></label>
          <label className="in"><span>{t("orgName")}</span><input name="name" type="text" /></label>
          <label className="in"><span>{t("note")}</span><textarea name="message" rows={3} /></label>
          <label className="in"><span>{t("emailOptional")}</span><input name="email" type="email" autoComplete="email" dir="ltr" /></label>
          <Honeypot />
          <Status state={state} done={t("thanks")} />
          <button className="btn btn--primary btn--wide" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("send")}</button>
        </form>
      )}
    </Frame>
  );
}

export function ContactForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { state, submit } = useForm("contact");
  return (
    <Frame title={t("contactTitle")} text={t("contactText")} onClose={onClose}>
      {state === "ok" ? <Status state={state} done={t("thanks")} /> : (
        <form onSubmit={(e) => submit(e)}>
          <label className="in"><span>{t("name")}</span><input name="name" type="text" required autoComplete="name" /></label>
          <label className="in"><span>{t("email")}</span><input name="email" type="email" required autoComplete="email" dir="ltr" /></label>
          <label className="in"><span>{t("message")}</span><textarea name="message" rows={5} required minLength={5} /></label>
          <Honeypot />
          <Status state={state} done={t("thanks")} />
          <button className="btn btn--primary btn--wide" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("send")}</button>
        </form>
      )}
    </Frame>
  );
}
