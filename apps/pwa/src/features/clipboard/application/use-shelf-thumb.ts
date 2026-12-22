import { useEffect, useState } from "preact/hooks";
import type { ShelfEntry } from "./ports.ts";
import { useClipboardFrame } from "./frame-context.ts";

/** Objekt-URL für das Vorschaubild einer Bild-Stufe; beim Wechsel oder Verschwinden wird sie zurückgegeben. Leer, solange nichts da ist. */
export function useShelfThumb(entry: ShelfEntry): string {
  const clipboardFrame = useClipboardFrame();
  const [quelle, setQuelle] = useState("");
  useEffect(() => {
    let lebt = true;
    let url = "";
    if (entry.asset) {
      void clipboardFrame.images.getImage(entry.asset).then((bild) => {
        if (!lebt || !bild) return;
        url = URL.createObjectURL(bild.blob);
        setQuelle(url);
      });
    }
    return () => {
      lebt = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [entry.asset]);
  return quelle;
}
