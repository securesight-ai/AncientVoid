import { useMemo, useState } from "preact/hooks";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { filterNotes } from "../domain/filter-notes.ts";
import { useVaultFrame } from "../application/frame-context.ts";
import { tv } from "../i18n.ts";
import { VaultNoteList } from "./VaultNoteList.tsx";
import { VaultPicker } from "./VaultPicker.tsx";
import { VaultToolbar } from "./VaultToolbar.tsx";
import { useOnline } from "./use-online.ts";
import { useVaultEditor } from "../application/use-vault-editor.ts";
import { useVaultNotes } from "../application/use-vault-notes.ts";

/**
 * EPIC-P49 (ADR-0063): Knowledge Vault — Notizen des Menschen in einem gewählten Ordner.
 * Suche nach Dateiname; Markdown mit debounced Auto-Save (kein manueller Speichern-Button).
 */
export function VaultPane({ initialFile = null }: { initialFile?: string | null }) {
  const vaultFrame = useVaultFrame();
  const [filter, setFilter] = useState("");
  const [newName, setNewName] = useState("");
  const online = useOnline();
  const editor = useVaultEditor(initialFile, online);
  const { selected, editMode, text, editorError, stale, saving, dirty, leaving } = editor;
  const notes = useVaultNotes(editor.setEditorError);
  const { state, loadError, files, truncated, picker, creating } = notes;
  // EPIC-P115: der Weg nach Obsidian existiert nur für einen zugeordneten Notizen-Ordner dieses Geräts.
  const obsidian = vaultFrame.useObsidianLink(state?.root ?? null, selected ?? undefined);

  const create = () => void notes.create(newName.trim(), (path) => {
    setNewName("");
    editor.openFile(path, true);
  });

  const filtered = useMemo(() => {
    if (!files) return null;
    return filterNotes(files, filter);
  }, [files, filter]);

  if (loadError && !state) return <div class="files-error" role="alert">{loadError}</div>;
  if (!state) return <EmptyState text={tv("vault.vault_loading")} />;
  if (picker) {
    return (
      <VaultPicker
        currentRoot={state.root}
        onDone={(s) => {
          // Neuer Root: alte Liste/Selektion sofort weg, bis die neue Liste steht.
          notes.adoptState(s);
          editor.clearSelection();
          setFilter("");
        }}
      />
    );
  }

  const current = files?.find((f) => f.path === selected) ?? null;
  return (
    <div class="vault-pane" data-testid="vault-pane">
      <VaultToolbar state={state} newName={newName} creating={creating} filter={filter} onNewName={setNewName} onFilter={setFilter} onCreate={create} onChangeFolder={() => void editor.leaveEditor(() => notes.setPicker(true))} />
      {editorError && <div class="files-error" role="alert">{editorError}</div>}
      {truncated && <div class="graph-banner">{tv("vault.list_capped")}</div>}
      <div class="vault-body">
        <VaultNoteList files={filtered} selected={selected} filter={filter} onOpen={editor.openFile} />
        {selected && (
          <div class="vault-file">
            <div class="vault-file-head">
              <Button class="vault-back" size="sm" variant="subtle" onClick={editor.showList} disabled={leaving || (editMode && dirty && !online)}>{tv("vault.back_to_list")}</Button>
              <strong class="vault-file-name" title={selected}>{selected.split("/").pop()}</strong>
              <Button title={tv("vault.file_in_own_window")} aria-label={tv("vault.file_in_own_window")} onClick={() => void vaultFrame.openPopout({ kind: "vault", path: selected })}>
                <span aria-hidden="true">⧉</span><span class="vault-popout-text">{tv("vault.own_window")}</span>
              </Button>
              <span class="vault-file-actions">
                {current?.editable && (
                  <>
                    {editMode ? (
                      <Button onClick={() => void editor.leaveEditor(() => editor.setEditMode(false))} disabled={leaving || (dirty && !online)}>{tv("vault.view")}</Button>
                    ) : (
                      <Button onClick={() => void editor.enterEdit(selected)}>{tv("vault.edit")}</Button>
                    )}
                  </>
                )}
                <Button data-testid="vault-copy" onClick={() => void editor.copy(selected)}>{editor.copyLabel}</Button>
              </span>
            </div>
            {obsidian && (
              <>
                <a class="ui-button device-app-link" href={obsidian.uri} data-testid="vault-obsidian">{tv("vault.open_in_obsidian")}</a>
                <p class="dim" data-testid="vault-obsidian-hint">{tv("vault.obsidian_hint", { vault: obsidian.vault })}</p>
              </>
            )}
            {editMode ? (
              <div class="vault-editor">
                {stale && <div class="files-error" role="alert">{tv("vault.note_changed")}</div>}
                {!online && <div class="graph-banner">{tv("vault.offline_locked")}</div>}
                <textarea
                  class="vault-textarea"
                  spellcheck={false}
                  readOnly={leaving}
                  value={text}
                  onInput={(e) => editor.scheduleSave((e.target as HTMLTextAreaElement).value)}
                />
                <div class="vault-editor-actions" aria-live="polite">
                  <span class="dim" data-testid="vault-save-status">{saving ? "speichere …" : dirty ? "ungespeichert" : "gespeichert"}</span>
                </div>
              </div>
            ) : (
              vaultFrame.renderFileViewer({ path: selected })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
