import { useEffect, useState } from "preact/hooks";
import { useClipboardFrame } from "./frame-context.ts";

/** Ablage-Einträge dieses Geräts (Stufen und Sprachnachrichten) — für Knöpfe ausserhalb des Blatts (Composer). */
export function useShelfCount(): number {
  const clipboardFrame = useClipboardFrame();
  const [count, setCount] = useState(() => clipboardFrame.shelf.visibleShelf().length);
  useEffect(() => {
    // Sprachnachrichten zählen mit: ihre Zahl am Knopf sagt, dass etwas wartet (ADR-0092-Nachtrag).
    const on = () => {
      const stufen = clipboardFrame.shelf.visibleShelf().length;
      void clipboardFrame.replay.listRecordings().then((r) => setCount(stufen + r.length));
    };
    on();
    const offShelf = clipboardFrame.shelf.subscribeShelf(on);
    const offReplay = clipboardFrame.replay.subscribeReplay(on);
    return () => {
      offShelf();
      offReplay();
    };
  }, []);
  return count;
}
