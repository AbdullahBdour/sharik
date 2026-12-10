import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A scrolling box with Sharik's own scroll bar instead of the browser's.
 * The box still scrolls natively (wheel, touch, keyboard, screen readers); only the bar is drawn by us.
 * `className` goes on the scrolling box, `outerClass` on the wrapper that holds the bar.
 */
export function ScrollArea({ className = "", outerClass = "", children, label }: { className?: string; outerClass?: string; children: ReactNode; label?: string }) {
  const vp = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ show: false, size: 0, pos: 0 });
  const drag = useRef<{ y: number; top: number } | null>(null);

  const measure = useCallback(() => {
    const el = vp.current;
    if (!el) return;
    const { scrollHeight: sh, clientHeight: ch, scrollTop: st } = el;
    if (sh <= ch + 1) return setBar((b) => (b.show ? { show: false, size: 0, pos: 0 } : b));
    const size = Math.max(28, (ch / sh) * ch);
    const pos = (st / (sh - ch)) * (ch - size);
    setBar({ show: true, size, pos });
  }, []);

  useEffect(() => {
    const el = vp.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [measure]);

  const scrollToRatio = (ratio: number) => {
    const el = vp.current;
    if (el) el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
  };

  const onThumbDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = { y: e.clientY, top: vp.current?.scrollTop ?? 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onThumbMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = vp.current;
    if (!drag.current || !el) return;
    const track = el.clientHeight - bar.size;
    if (track <= 0) return;
    const delta = ((e.clientY - drag.current.y) / track) * (el.scrollHeight - el.clientHeight);
    el.scrollTop = drag.current.top + delta;
  };
  const onThumbUp = () => { drag.current = null; };

  const onTrackDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = vp.current;
    if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - r.top - bar.size / 2;
    scrollToRatio(Math.min(1, Math.max(0, y / (r.height - bar.size))));
  };

  return (
    <div className={"sa " + outerClass}>
      <div ref={vp} className={"sa__vp " + className} onScroll={measure} tabIndex={label ? 0 : undefined} aria-label={label}>
        {children}
      </div>
      {bar.show && (
        <div className="sa__track" aria-hidden="true" onPointerDown={onTrackDown}>
          <div
            className={"sa__thumb" + (drag.current ? " on" : "")}
            style={{ height: bar.size, transform: `translateY(${bar.pos}px)` }}
            onPointerDown={onThumbDown}
            onPointerMove={onThumbMove}
            onPointerUp={onThumbUp}
            onPointerCancel={onThumbUp}
          />
        </div>
      )}
    </div>
  );
}
