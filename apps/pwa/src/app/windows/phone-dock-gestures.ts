import { useEffect } from "preact/hooks";
import { cycle, setSwitcherOpen } from "./phone-windows-store.ts";

const SWIPE_PX = 48;

/** Wischen auf der unteren Leiste (Dock bzw. Session-Leiste); Texteingaben bleiben unberührt. */
export function useDockGestures(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number; at: number } | null = null;
    const ignore = (el: EventTarget | null) => {
      if (!(el instanceof Element)) return true;
      if (!el.closest(".dock-stack, nav.dock")) return true;
      return !!el.closest("textarea, input, select, [contenteditable], .sheet, .more-sheet, .pw-switcher");
    };
    const down = (e: TouchEvent) => {
      if (e.touches.length !== 1 || ignore(e.target)) {
        start = null;
        return;
      }
      const p = e.touches[0]!;
      start = { x: p.clientX, y: p.clientY, at: Date.now() };
    };
    const up = (e: TouchEvent) => {
      if (!start) return;
      const p = e.changedTouches[0]!;
      const dx = p.clientX - start.x;
      const dy = p.clientY - start.y;
      const quick = Date.now() - start.at < 900;
      start = null;
      if (!quick) return;
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
        // Ein Wisch über SWIPE_PX löst im Browser keinen Klick aus — keine Klicksperre nötig.
        cycle(dx < 0 ? 1 : -1);
        return;
      }
      if (dy < -SWIPE_PX && Math.abs(dy) > Math.abs(dx) * 1.5) {
        setSwitcherOpen(true);
      }
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchend", up, { passive: true });
    document.addEventListener("touchcancel", () => (start = null), { passive: true });
    return () => {
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchend", up);
    };
  }, [enabled]);
}
