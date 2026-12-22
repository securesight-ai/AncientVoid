import type { ShelfEntry } from "../application/ports.ts";
import { useClipboardFrame } from "../application/frame-context.ts";
import { useShelfThumb } from "../application/use-shelf-thumb.ts";

/** echtes Vorschaubild aus dem Blob — Objekt-URL, beim Verschwinden zurueckgegeben */
export function ShelfThumb({ entry }: { entry: ShelfEntry }) {
  const clipboardFrame = useClipboardFrame();
  const quelle = useShelfThumb(entry);
  return quelle ? (
    <img class="shelf-thumb" data-testid="shelf-thumb" src={quelle} alt={clipboardFrame.shelf.imageCaption(entry)} />
  ) : (
    <span class="shelf-thumb shelf-thumb-fehlt" data-testid="shelf-thumb" aria-hidden="true">?</span>
  );
}
