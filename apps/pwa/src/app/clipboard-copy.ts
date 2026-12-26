/**
 * ADR-0090: EIN Weg für alles, was die App kopiert. Vorher schrieb jede Stelle einzeln
 * in `navigator.clipboard` — der Text war nach dem nächsten Kopieren weg. Jetzt liegt er
 * zusätzlich in der mehrstufigen Ablage (`shared/clipboard-shelf.ts`).
 *
 * Ehrlich dabei: schlägt das System-Clipboard fehl (unsicherer Kontext), bleibt die Stufe
 * trotzdem in der Ablage — „Auswahl wird nie still verloren“ gilt auch ohne Clipboard-API.
 *
 * BUG-0107: `copyWithRetry` lebt hier in shared (nicht unter features/), damit die
 * Architekturgrenze shared↛features hält.
 */
import { pushShelf, type ShelfOrigin } from "./clipboard-shelf.ts";

export const COPY_RETRY_DELAY_MS = 150;

export async function copyWithRetry(
  text: string,
  writeText: (t: string) => Promise<void>,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<boolean> {
  try {
    await writeText(text);
    return true;
  } catch {
    // transient (Renderer/Clipboard-Service unter Last): genau ein Retry
    await sleep(COPY_RETRY_DELAY_MS);
    try {
      await writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}

export interface CopyOptions {
  /** Token, Kennwörter: die Ablage bekommt davon nichts ab (ADR-0090). */
  secret?: boolean;
}

/** In die System-Zwischenablage und eine Stufe tiefer in die Ablage. */
export async function copyIntoShelf(text: string, origin: ShelfOrigin, opts: CopyOptions = {}): Promise<boolean> {
  const ok = await copyTextIntoSystem(text);
  pushShelf(text, origin, opts);
  return ok;
}

/**
 * Der eine Weg für Text in die System-Zwischenablage. BUG-0478: Fehlt die Clipboard-API
 * (unsicherer Kontext) oder lehnt sie ab (am Handy ohne Fokus der Seite), ging gar nichts
 * mehr. Dann schreibt der alte Weg über eine Area — er läuft noch im selben Tipp.
 */
export async function copyTextIntoSystem(text: string, fallback: (text: string) => boolean = copyByArea): Promise<boolean> {
  if (navigator.clipboard && (await copyWithRetry(text, (t) => navigator.clipboard!.writeText(t)))) return true;
  return fallback(text);
}

function copyByArea(text: string): boolean {
  const area = document.createElement("textarea");
  area.className = "copy-fallback";
  area.value = text;
  // Readonly: Auf dem Handy ginge sonst die Tastatur auf.
  area.setAttribute("readonly", "");
  const focused = document.activeElement;
  document.body.appendChild(area);
  try {
    area.focus({ preventScroll: true });
    area.select();
    // Ältere Safari-Versionen wählen nur über den Bereich, nicht über select().
    area.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    if (focused && typeof (focused as HTMLElement).focus === "function")
      (focused as HTMLElement).focus({ preventScroll: true });
  }
}

/**
 * ADR-0093: ein Bild zurück ins System-Clipboard. Ohne `ClipboardItem` (älterer
 * Browser, unsicherer Kontext) sagt die Rueckgabe ehrlich „nein“ — die App behauptet
 * keinen Erfolg.
 */
export async function copyImageIntoSystem(blob: Blob, mime: string): Promise<boolean> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ [mime]: blob })]);
    return true;
  } catch {
    return false;
  }
}
