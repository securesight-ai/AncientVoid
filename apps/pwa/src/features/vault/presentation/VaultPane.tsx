import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { filterNotes } from "../domain/filter-notes.ts";
import { useVaultFrame } from "../application/frame-context.ts";
import { tv } from "../i18n.ts";
import { VaultNoteList } from "./VaultNoteList.tsx";
import { VaultPicker } from "./VaultPicker.tsx";
import { VaultCollection } from "./VaultCollection.tsx";
import { NoteEditor } from "./NoteEditor.tsx";
import { pinnedFirst } from "../domain/prefs.ts";
import { useOnline } from "./use-online.ts";
import { useVaultEditor } from "../application/use-vault-editor.ts";
import { useVaultPrefs } from "../application/use-vault-prefs.ts";
import { useVaultNotes } from "../application/use-vault-notes.ts";

/**
 * EPIC-P49 (ADR-0063): Knowledge Vault — Notizen des Menschen in einem gewählten Ordner.
 * Suche nach Dateiname; Markdown mit debounced Auto-Save (kein manueller Speichern-Button).
 */
export function VaultPane({ initialFile = null }: { initialFile?: string | null }) {
  const vaultFrame = useVaultFrame();
  const [filter, setFilter] = useState("");
  const online = useOnline();
  const rootRef = useRef<string | null>(null);
  const editor = useVaultEditor(initialFile, online, rootRef);
  const { selected, editMode, editorError, dirty, leaving } = editor;
  const notes = useVaultNotes(editor.setEditorError);
  const { state, loadError, files, truncated, picker, creating } = notes;
  rootRef.current = state?.root ?? null;
  const prefs = useVaultPrefs(state?.root ?? null);
  // EPIC-P115: der Weg nach Obsidian existiert nur für einen zugeordneten Notizen-Ordner dieses Geräts.
  const obsidian = vaultFrame.useObsidianLink(state?.root ?? null, selected ?? undefined);

  const create = (name: string, onDone: () => void) => void notes.create(name, (path) => {
    onDone();
    editor.openFile(path, true);
  });
  // Nach dem Auto-Save zeigt „zuletzt bearbeitet“ sonst die Zeit vom Öffnen.
  const wasDirty = useRef(false);
  useEffect(() => {
    if (wasDirty.current && !dirty) notes.reloadFiles();
    wasDirty.current = dirty;
  }, [dirty]);

  const filtered = useMemo(() => {
    if (!files) return null;
    return pinnedFirst(filterNotes(files, filter), prefs.pins);
  }, [files, filter, prefs.pins]);

  if (loadError && !state) return <div class="files-error" role="alert">{loadError}</div>;
  if (!state) return <EmptyState text={tv("vault.vault_loading")} />;
  if (picker) {
    return (
      <VaultPicker
        currentRoot={state.root}
        recent={prefs.folders}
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
  const fileName = selected?.split("/").pop() ?? "";
  const pinned = selected !== null && prefs.pins.includes(selected);
  const edited = current ? new Date(current.modifiedAt) : null;
  return (
    <div class="vault-pane" data-testid="vault-pane">
      <VaultCollection
        state={state}
        count={files?.length ?? null}
        pinned={files?.filter((f) => prefs.pins.includes(f.path)).length ?? 0}
        creating={creating}
        backDisabled={leaving || (editMode && dirty && !online)}
        onBack={editor.showList}
        onCreate={create}
      />
      {editorError && <div class="files-error" role="alert">{editorError}</div>}
      {truncated && <div class="graph-banner">{tv("vault.list_capped")}</div>}
      <div class="vault-body">
        <div class="vault-index">
          <input class="vault-search" type="search" placeholder={tv("vault.search_note2")} aria-label={tv("vault.search_note")} data-testid="vault-search" value={filter} onInput={(e) => setFilter((e.target as HTMLInputElement).value)} />
          <VaultNoteList files={filtered} selected={selected} filter={filter} pins={prefs.pins} onOpen={editor.openFile} />
          <Button class="vault-change" variant="subtle" onClick={() => void editor.leaveEditor(() => notes.setPicker(true))}>{tv("vault.change_folder")}</Button>
        </div>
        {!selected && <div class="vault-none"><EmptyState text={tv("vault.nothing_open")} /></div>}
        {selected && (
          <div class={`vault-file${pinned ? " pinned" : ""}`}>
            <div class="vault-sheet-title">
              <span class="vault-eyebrow">{state.label}{edited && ` · ${edited.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}`}</span>
              <h3>{fileName.replace(/\.md$/i, "")}</h3>
              <p class="dim"><span class="vault-file-name" title={selected}>{fileName}</span>{edited && <span> · {tv("vault.edited_at", { time: edited.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) })}</span>}</p>
            </div>
            <div class="vault-file-head">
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
                <Button aria-pressed={pinned} onClick={() => prefs.toggle(selected)}>{tv(pinned ? "vault.unpin" : "vault.pin")}</Button>
                <Button data-testid="vault-copy" onClick={() => void editor.copy(selected)}>{editor.copyLabel}</Button>
              </span>
            </div>
            {obsidian && (
              <>
                <a class="ui-button device-app-link" href={obsidian.uri} data-testid="vault-obsidian">{tv("vault.open_in_obsidian")}</a>
                <p class="dim" data-testid="vault-obsidian-hint">{tv("vault.obsidian_hint", { vault: obsidian.vault })}</p>
              </>
            )}
            {editor.copiedTo && <div class="graph-banner" role="status">{tv("vault.copy_kept", { name: editor.copiedTo })}</div>}
            {editor.hasDraft && (
              <div class="files-stale" role="status">
                {tv("vault.draft_found")}{" "}
                <Button onClick={() => void editor.enterEdit(selected)}>{tv("vault.draft_resume")}</Button>
              </div>
            )}
            {editMode ? (
              <NoteEditor key={selected} editor={editor} online={online} onCopied={notes.reloadFiles} />
            ) : (
              vaultFrame.renderFileViewer({ path: selected })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
