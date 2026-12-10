import { useI18n } from "../lib/i18n";
import { FIELD, FIELD_ICON } from "../lib/labels";
import { Modal } from "./Modal";

export const MAJORS = ["tech", "ai", "cyber", "bit", "engineering", "business", "finance", "marketing", "design", "medicine", "pharmacy", "health", "science", "energy", "law", "languages", "social", "media", "education", "agriculture", "sports"];

/** First-visit question: "What's your major?" Saved in this browser only. */
export function MajorPicker({ current, counts, onPick, onClose }: { current: string; counts: Record<string, number>; onPick: (f: string) => void; onClose: () => void }) {
  const { lang, t } = useI18n();
  return (
    <Modal onClose={onClose} label={t("pickMajor")}>
      <div className="mp">
        <p className="mp__kicker">{t("welcome")}</p>
        <h2 className="mp__title">{t("welcomeQ")}</h2>
        <div className="mp__grid">
          {MAJORS.map((f) => (
            <button key={f} className={"mp__opt" + (current === f ? " on" : "")} onClick={() => onPick(f)}>
              <span className="mp__icon" aria-hidden="true">{FIELD_ICON[f]}</span>
              <span className="mp__name">{FIELD[lang][f]}</span>
              <span className="mp__n">{counts[f] ?? 0}</span>
            </button>
          ))}
        </div>
        <button className="linkbtn mp__all" onClick={() => onPick("")}>{t("showAll")}</button>
        <p className="muted mp__note">{t("changeLater")}</p>
      </div>
    </Modal>
  );
}
