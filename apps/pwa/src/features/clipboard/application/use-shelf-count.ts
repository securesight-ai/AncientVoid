import { useEffect, useState } from "preact/hooks";
import { clipboardReplay, clipboardShelf } from "./frame.ts";

/** Ablage-Einträge dieses Geräts (Stufen und Sprachnachrichten) — für Knöpfe ausserhalb des Blatts (Composer). */
export function useShelfCount(): number {
  const [count, setCount] = useState(() => clipboardShelf().visibleShelf().length);
  useEffect(() => {
    // Sprachnachrichten zählen mit: ihre Zahl am Knopf sagt, dass etwas wartet (ADR-0092-Nachtrag).
    const on = () => {
      const stufen = clipboardShelf().visibleShelf().length;
      void clipboardReplay().listRecordings().then((r) => setCount(stufen + r.length));
    };
    on();
    const offShelf = clipboardShelf().subscribeShelf(on);
    const offReplay = clipboardReplay().subscribeReplay(on);
    return () => {
      offShelf();
      offReplay();
    };
  }, []);
  return count;
}
