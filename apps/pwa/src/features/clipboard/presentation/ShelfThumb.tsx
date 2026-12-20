import { useEffect, useState } from "preact/hooks";
import type { ShelfEntry } from "../application/ports.ts";
import { useClipboardFrame } from "../application/frame-context.ts";

/** echtes Vorschaubild aus dem Blob — Objekt-URL, beim Verschwinden zurueckgegeben */
export function ShelfThumb({ entry }: { entry: ShelfEntry }) {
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
  return quelle ? (
    <img class="shelf-thumb" data-testid="shelf-thumb" src={quelle} alt={clipboardFrame.shelf.imageCaption(entry)} />
  ) : (
    <span class="shelf-thumb shelf-thumb-fehlt" data-testid="shelf-thumb" aria-hidden="true">?</span>
  );
}
