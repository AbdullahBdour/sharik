import { ScrollArea } from "./ScrollArea";
import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";

/** Bottom sheet on phones, centered card on larger screens. Closes on Escape, backdrop tap or the × button. */
export function Modal({ onClose, label, children, variant = "sheet", footer }: { onClose: () => void; label: string; children: ReactNode; variant?: "sheet" | "side"; footer?: ReactNode }) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.classList.add("locked");
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("locked");
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className={`overlay overlay--${variant}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`panel panel--${variant}`} role="dialog" aria-modal="true" aria-label={label} ref={panel} tabIndex={-1}>
        <div className="panel__grab" aria-hidden="true" />
        <button className="panel__close" onClick={onClose} aria-label={t("close")}>×</button>
        <ScrollArea outerClass="panel__bodywrap" className="panel__body">{children}</ScrollArea>
        {footer && <div className="panel__foot">{footer}</div>}
      </div>
    </div>
  );
}
