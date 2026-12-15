import { useEffect, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { Sheet } from "../../../shared/ui/Sheet.tsx";
import { Button, EmptyState, Switch } from "../../../shared/ui/index.ts";
import { ago } from "../domain/ago.ts";
import type { ReplaySummary, ShelfEntry } from "../application/ports.ts";
import {
  clipboardAttach,
  clipboardCopy,
  clipboardImages,
  clipboardIngest,
  clipboardPaste,
  clipboardRecognize,
  clipboardReplay,
  clipboardShelf,
} from "../application/frame.ts";
import { ShelfGlyph } from "./ShelfGlyph.tsx";
import { ShelfThumb } from "./ShelfThumb.tsx";
import { ShelfVoiceList } from "./ShelfVoice.tsx";
import { tClipboard } from "../i18n.ts";

/**
 * ADR-0090: die mehrstufige Zwischenablage. Sechs Stufen sichtbar, jede mit Einfügen,
 * Zurückholen und Entfernen. Was hier steht, liegt nur in diesem Browser — der Hinweis am
 * Ende ist keine Deko, er ist die Zusage des Designs.
 */
export function ClipboardShelf() {
  const shelf = clipboardShelf();
  const ingest = clipboardIngest();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ShelfEntry[]>(() => shelf.visibleShelf());
  const [aufnahmen, setAufnahmen] = useState<ReplaySummary[]>([]);
  // ADR-0093: extern Kopiertes hereinholen — der Schalter bleibt hier sichtbar, weil
  // „die App liest mein Clipboard“ eine Entscheidung ist, keine Selbstverständlichkeit.
  const [an, setAn] = useState(() => ingest.ingestEnabled());
  const [lage, setLage] = useState<"erlaubt" | "verweigert" | "weiss nicht">("weiss nicht");

  const [note, setNote] = useState("");
  const [armed, setArmed] = useState(false);

  const sync = () => setEntries(shelf.visibleShelf());
  const syncVoice = () => void clipboardReplay().listRecordings().then(setAufnahmen);
  // Das Blatt ist appweit montiert — hier hoert die App auf, beim Wiederkommen
  // ins System-Clipboard zu schauen (ADR-0093).
  useEffect(() => ingest.installClipboardIngest(), []);

  useEffect(() => {
    const auf = () => setAn(ingest.ingestEnabled());
    return ingest.subscribeIngest(auf);
  }, []);
  useEffect(() => {
    if (!open) return;
    void ingest.erlaubnisLage().then(setLage);
  }, [open]);

  useEffect(() => {
    const open_ = () => {
      sync();
      setNote("");
      setArmed(false);
      setOpen(true);
    };
    const offOpen = shelf.subscribeOpenShelf(open_);
    const offShelf = shelf.subscribeShelf(sync);
    return () => {
      offOpen();
      offShelf();
    };
  }, []);
  useEffect(() => {
    const off = clipboardReplay().subscribeReplay(syncVoice);
    syncVoice();
    return off;
  }, []);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const insert = async (entry: ShelfEntry) => {
    shelf.useShelf(entry.id);
    const where = await clipboardPaste().pasteTranscript(entry.text, { shelve: false });
    if (where === "nowhere") {
      const ok = await copyBack(entry);
      setNote(ok ? "kein Feld fokussiert — in die Zwischenablage geholt" : "weder Feld noch Zwischenablage — Text hier ablesen");
      return;
    }
    setOpen(false);
  };

  const copyBack = async (entry: ShelfEntry): Promise<boolean> => {
    shelf.useShelf(entry.id);
    if (!navigator.clipboard) return false;
    try {
      await navigator.clipboard.writeText(entry.text);
      setNote("in die Zwischenablage zurückgeholt");
      return true;
    } catch {
      setNote("Zwischenablage nicht erlaubt — Text hier ablesen");
      return false;
    }
  };

  const remove = (entry: ShelfEntry) => {
    shelf.dropShelf(entry.id);
    // ADR-0093: zu einer Bild-Stufe gehört auch ihre Rohpixelf — „entfernen“ meint weg.
    if (entry.asset) void clipboardImages().dropImage(entry.asset);
    sync();
  };

  // ADR-0093: ein Screenshot aus einer anderen App an die Session haengen — derselbe Weg
  // wie die Bueroeklammer (Hochladen, Lese-Status im Anhaenger-Chip).
  const anhaengen = async (entry: ShelfEntry): Promise<void> => {
    if (!entry.asset) return;
    const bild = await clipboardImages().getImage(entry.asset);
    if (!bild) {
      setNote("Bild ist nicht mehr da — die Stufe zeigt ins Leere.");
      remove(entry);
      return;
    }
    const name = `screenshot-${new Date(bild.at).toISOString().replace(/[:.]/g, "-")}.${bild.mime === "image/jpeg" ? "jpg" : "png"}`;
    clipboardAttach().requestAttach(new File([bild.blob], name, { type: bild.mime }));
    shelf.useShelf(entry.id);
    setNote("angehängt — der Anhang wird gelesen (OCR), danach kann er im Chat verwendet werden");
    sync();
  };

  const bildZurueck = async (entry: ShelfEntry): Promise<void> => {
    if (!entry.asset) return;
    const bild = await clipboardImages().getImage(entry.asset);
    if (!bild) {
      setNote("Bild ist nicht mehr da.");
      remove(entry);
      return;
    }
    const geklappt = await clipboardCopy().copyImageIntoSystem(bild.blob, bild.mime);
    if (geklappt) {
      shelf.useShelf(entry.id);
      setNote("Bild in die Zwischenablage zurückgeholt");
    } else {
      setNote("Dieser Browser kann kein Bild ins System-Clipboard legen — „anhängen“ funktioniert.");
    }
    sync();
  };

  const clearAll = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    shelf.clearShelf();
    setArmed(false);
    sync();
    setNote("Ablage geleert");
  };

  const [voiceBusy, setVoiceBusy] = useState(false);
  const voiceNeu = async (aufnahme: ReplaySummary) => {
    setVoiceBusy(true);
    try {
      setNote((await clipboardRecognize().reRecognize(aufnahme)).note);
    } finally {
      setVoiceBusy(false);
      syncVoice();
    }
  };
  const voiceWeg = async (aufnahme: ReplaySummary) => {
    await clipboardRecognize().discardReplay(aufnahme);
    syncVoice();
  };

  if (!open) return null;
  // BUG-0305: Die Ablage öffnet auch über dem Neue-Session-Modal in #app.
  return createPortal(
    <Sheet open onClose={() => setOpen(false)} label={tClipboard("clipboard.clipboard_shelf")} testid="clipboard-shelf">
      <div class="shelf">
        <header class="shelf-head">
          <h2 class="shelf-title">{tClipboard("clipboard.shelf")}</h2>
          <p class="shelf-sub">
            {entries.length === 0 ? "leer" : `${entries.length} von ${shelf.SHELF_MAX} Stufen`} {tClipboard("clipboard.newest_first")}
          </p>
          {entries.length > 0 && (
            <button
              type="button"
              class="link-btn shelf-clear"
              data-testid="shelf-clear"
              onClick={clearAll}
              title={tClipboard("clipboard.tap_asks")}
            >
              {armed ? "wirklich alles löschen?" : "alle löschen"}
            </button>
          )}
        </header>

        {entries.length === 0 && aufnahmen.length === 0 ? (
          <EmptyState
            icon={<ShelfGlyph />}
            text={tClipboard("clipboard.shelf_empty")}
            action={<Button size="sm" onClick={() => setOpen(false)}>{tClipboard("clipboard.close")}</Button>}
          />
        ) : (
          <ul class="shelf-list" data-testid="shelf-list">
            {entries.map((entry, index) => (
              <li class="shelf-row" data-testid="shelf-row" key={entry.id}>
                <span class="shelf-step" aria-hidden="true">{index + 1}</span>
                <div class="shelf-body">
                  {entry.kind === "bild" ? (
                    <div class="shelf-bild">
                      <ShelfThumb entry={entry} />
                      <p class="shelf-text shelf-caption">{shelf.imageCaption(entry)}</p>
                    </div>
                  ) : (
                    <p class="shelf-text">{entry.text}</p>
                  )}
                <div class="shelf-meta">
                  <span class="shelf-origin">{shelf.SHELF_ORIGIN_LABEL[entry.origin]}</span>
                  <span class="dim">{ago(entry.at)}</span>
                  {entry.uses > 0 && <span class="dim">{entry.uses + 1}{tClipboard("clipboard.fetched")}</span>}
                  {entry.cut && <span class="dim">{tClipboard("clipboard.truncated")}</span>}
                </div>
                <div class="shelf-actions">
                  {entry.kind === "bild" ? (
                    <Button size="sm" data-testid="shelf-attach" onClick={() => void anhaengen(entry)}>{tClipboard("clipboard.attach")}</Button>
                  ) : (
                    <Button size="sm" data-testid="shelf-insert" onClick={() => void insert(entry)}>{tClipboard("clipboard.paste")}</Button>
                  )}
                  <button type="button" class="link-btn shelf-copy" data-testid="shelf-copy" onClick={() => void (entry.kind === "bild" ? bildZurueck(entry) : copyBack(entry))}>{tClipboard("clipboard.to_clipboard")}</button>
                  <span class="shelf-dot" aria-hidden="true">·</span>
                  <button type="button" class="link-btn shelf-drop" data-testid="shelf-drop" onClick={() => remove(entry)}>{tClipboard("clipboard.remove")}</button>
                </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <ShelfVoiceList
          aufnahmen={aufnahmen}
          voiceBusy={voiceBusy}
          onNeu={(a) => void voiceNeu(a)}
          onWeg={(a) => void voiceWeg(a)}
        />

        {note && <p class="shelf-note" role="status" data-testid="shelf-note">{note}</p>}
        <div class="shelf-ingest">
          <span>{tClipboard("clipboard.import_other_apps")}</span>
          <Switch label={tClipboard("clipboard.import_other_apps")} checked={an} onChange={(next) => { setAn(next); ingest.setIngestEnabled(next); }} />
        </div>
        <p class="shelf-ingest-hinweis">
          {lage === "verweigert"
            ? "Der Browser verweigert das Lesen der System-Zwischenablage — in den Browser-Einstellungen erlauben."
            : "Beim Wiederkommen wird einmal ins System-Clipboard geschaut (Text und Screenshot). Was kopiert wurde, während die App geschlossen war, kann kein Browser nachholen."}
        </p>
        <p class="shelf-privacy">
          {tClipboard("clipboard.device_only")} {shelf.SHELF_LEVELS} {tClipboard("clipboard.levels_until")} {shelf.SHELF_MAX}{tClipboard("clipboard.images_separate")}
        </p>
      </div>
    </Sheet>,
    document.body,
  );
}
