import { createPortal } from "preact/compat";
import { Sheet } from "../../../shared/ui/Sheet.tsx";
import { Button, EmptyState, Switch } from "../../../shared/ui/index.ts";
import { ago } from "../domain/ago.ts";
import { useClipboardShelf } from "../application/use-clipboard-shelf.ts";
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
  const { shelf, open, close, entries, aufnahmen, an, toggleIngest, lage, note, armed, voiceBusy, insert, copyBack, remove, anhaengen, bildZurueck, clearAll, voiceNeu, voiceWeg } = useClipboardShelf();

  if (!open) return null;
  // BUG-0305: Die Ablage öffnet auch über dem Neue-Session-Modal in #app.
  return createPortal(
    <Sheet open onClose={close} label={tClipboard("clipboard.clipboard_shelf")} testid="clipboard-shelf">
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
            action={<Button size="sm" onClick={() => close()}>{tClipboard("clipboard.close")}</Button>}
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
          <Switch label={tClipboard("clipboard.import_other_apps")} checked={an} onChange={toggleIngest} />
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
