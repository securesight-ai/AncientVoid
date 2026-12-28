import { useEffect, useState } from "preact/hooks";
import { Button, Markdown, Segmented } from "../../../shared/ui/index.ts";
import type { useVaultEditor } from "../application/use-vault-editor.ts";
import { tv } from "../i18n.ts";

const PREVIEW_MS = 150;

/** Markdown erst nach einer kurzen Tipp-Pause neu zeichnen, damit lange Notizen flüssig bleiben. */
function usePaused(text: string): string {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setShown(text), PREVIEW_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return shown;
}

/** EPIC-P128 T128.6: Text und Vorschau, breit nebeneinander, schmal umschaltbar; Konflikte zeigen beide Fassungen. */
export function NoteEditor({ editor, online, onCopied }: { editor: ReturnType<typeof useVaultEditor>; online: boolean; onCopied: () => void }) {
  const { text, conflict, saving, dirty, leaving, draftKept } = editor;
  const [pane, setPane] = useState<"text" | "preview">("text");
  const preview = usePaused(text);
  const status = conflict ? "vault.status_conflict" : saving ? "vault.status_saving" : !dirty ? "vault.status_saved" : draftKept ? "vault.status_draft" : "vault.status_dirty";
  return (
    <div class="vault-editor">
      {conflict && (
        <div class="files-stale vault-conflict" role="alert" data-testid="vault-conflict">
          <p>{tv("vault.note_changed")}</p>
          {conflict.text !== null && (
            <details>
              <summary>{tv("vault.conflict_show")}</summary>
              <pre class="vault-theirs">{conflict.text}</pre>
            </details>
          )}
          <span class="vault-conflict-actions">
            <Button variant="primary" disabled={saving || !online} onClick={() => void editor.keepBoth(onCopied)}>{tv("vault.keep_both")}</Button>
            <Button disabled={saving || !online} onClick={editor.keepMine}>{tv("vault.keep_mine")}</Button>
            <Button disabled={saving} onClick={editor.takeTheirs}>{tv("vault.take_theirs")}</Button>
          </span>
        </div>
      )}
      {!online && <div class="graph-banner">{tv("vault.offline_locked")}</div>}
      <div class="vault-pane-switch">
        <Segmented label={tv("vault.editor_view")} value={pane} onChange={setPane} options={[{ value: "text", label: tv("vault.pane_text") }, { value: "preview", label: tv("vault.pane_preview") }]} />
      </div>
      <div class="vault-split" data-pane={pane}>
        <textarea
          class="vault-textarea"
          aria-label={tv("vault.pane_text")}
          spellcheck={false}
          readOnly={leaving}
          value={text}
          onInput={(e) => editor.scheduleSave((e.target as HTMLTextAreaElement).value)}
        />
        <section class="vault-preview" data-testid="vault-preview" aria-label={tv("vault.pane_preview")} tabIndex={0}>
          <Markdown text={preview} />
        </section>
      </div>
      <div class="vault-editor-foot" aria-live="polite">
        <span class="dim">{tv("vault.format_markdown")}</span>
        <span class="vault-status" data-testid="vault-save-status">{tv(status)}</span>
      </div>
    </div>
  );
}
