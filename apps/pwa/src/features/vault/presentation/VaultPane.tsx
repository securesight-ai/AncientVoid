import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { VaultFile, VaultState } from "@ancientvoid/contracts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { filterNotes } from "../domain/filter-notes.ts";
import { formatBytes } from "../domain/format-bytes.ts";
import { useVaultFrame } from "../application/frame-context.ts";
import { tv } from "../i18n.ts";
import { VaultNoteList } from "./VaultNoteList.tsx";
import { VaultPicker } from "./VaultPicker.tsx";
import { VaultToolbar } from "./VaultToolbar.tsx";
import { useOnline } from "./use-online.ts";
import { useVaultCopy } from "../application/use-vault-copy.ts";
import { useVaultActions } from "../application/use-vault-actions.ts";

const AUTOSAVE_MS = 600;
/**
 * EPIC-P49 (ADR-0063): Knowledge Vault — Notizen des Menschen in einem gewählten Ordner.
 * Suche nach Dateiname; Markdown mit debounced Auto-Save (kein manueller Speichern-Button).
 */
export function VaultPane({ initialFile = null }: { initialFile?: string | null }) {
  const vaultFrame = useVaultFrame();
  const { hashes } = vaultFrame;
  const vault = useVaultActions();
  const [state, setState] = useState<VaultState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState<string | null>(initialFile);
  const [editMode, setEditMode] = useState(false);
  const [text, setText] = useState("");
  const [editorError, setEditorError] = useState("");
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [filter, setFilter] = useState("");

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [picker, setPicker] = useState(false);
  const online = useOnline();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const savedText = useRef("");
  const textRef = useRef(text);
  const revisionRef = useRef("");
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const kopie = useVaultCopy(editMode, textRef, setEditorError);

  const reloadState = () => {
    vault
      .state()
      .then((s) => {
        setState(s);
        setLoadError("");
        setPicker(!s.configured);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Vault-Status nicht erreichbar."));
  };
  useEffect(reloadState, [vault]);

  useEffect(() => {
    if (initialFile === selectedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    selectedRef.current = initialFile;
    setSelected(initialFile);
    setEditMode(false);
  }, [initialFile]);

  const reloadFiles = () => {
    if (!state?.configured) return;
    vault
      .files()
      .then((l) => {
        setFiles(l.files);
        setTruncated(l.truncated);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Vault-Liste nicht erreichbar."));
  };
  useEffect(reloadFiles, [vault, state?.configured, state?.root]);

  const leaveEditor = async (next: () => void) => {
    if (leaving) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (editMode && (inFlight.current || textRef.current !== savedText.current)) {
      if (!online) return;
      setLeaving(true);
      const saved = await saveLatest();
      setLeaving(false);
      if (!saved || textRef.current !== savedText.current) return;
    }
    next();
  };

  const openFile = (path: string, edit = false) => void leaveEditor(() => {
    if (!edit && vaultFrame.openContent({ sessionId: "", content: { kind: "page", page: "vault", vaultFile: path, hash: hashes.vaultFile(path) } })) return;
    selectedRef.current = path;
    setSelected(path);
    setEditMode(false);
    setEditorError("");
    setStale(false);
    setDirty(false);
    if (edit) void enterEdit(path);
    else location.hash = hashes.vaultFile(path);
  });

  const showList = () => void leaveEditor(() => {
    selectedRef.current = null;
    setSelected(null);
    setEditMode(false);
    setEditorError("");
    const hash = hashes.pageVault();
    if (!vaultFrame.openContent({ sessionId: "", content: { kind: "page", page: "vault", hash } })) location.hash = hash;
  });

  const enterEdit = (path: string) => {
    vault
      .read(path)
      .then((r) => {
        if (selectedRef.current !== path) return;
        if (r.text === null) {
          setEditorError(`Datei zu groß für den Editor (${formatBytes(r.bytes)}) — Ansehen funktioniert.`);
          return;
        }
        textRef.current = r.text;
        savedText.current = r.text;
        revisionRef.current = r.revision;
        setText(r.text);
        setEditMode(true);
        setEditorError("");
        setStale(false);
        setDirty(false);
      })
      .catch((err: unknown) => setEditorError(err instanceof Error ? err.message : "Nicht lesbar."));
  };

  const saveLatest = async (): Promise<boolean> => {
    const path = selectedRef.current;
    if (!path || !online) return false;
    while (inFlight.current) {
      if (!(await inFlight.current) || selectedRef.current !== path) return false;
    }
    const body = textRef.current;
    if (body === savedText.current) return true;
    setSaving(true);
    // Eine zweite Änderung wartet auf die Revision des ersten Schreibvorgangs.
    const request = vault
      .save(path, body, revisionRef.current)
      .then((r) => {
        if (selectedRef.current !== path) return false;
        revisionRef.current = r.revision;
        savedText.current = body;
        setDirty(textRef.current !== body);
        setStale(false);
        setEditorError("");
        return true;
      })
      .catch((err: unknown) => {
        if (selectedRef.current === path) {
          if (err instanceof Error && err.message.includes("geändert")) setStale(true);
          else setEditorError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
        }
        return false;
      })
      .finally(() => {
        inFlight.current = null;
        setSaving(false);
      });
    inFlight.current = request;
    return request;
  };

  const scheduleSave = (nextText: string) => {
    textRef.current = nextText;
    setText(nextText);
    setDirty(nextText !== savedText.current);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void saveLatest();
    }, AUTOSAVE_MS);
  };

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const create = () => {
    const name = newName.trim();
    if (name === "" || creating) return;
    setCreating(true);
    vault
      .create(name)
      .then((f) => {
        setCreating(false);
        setNewName("");
        reloadFiles();
        openFile(f.path, true);
      })
      .catch((err: unknown) => {
        setCreating(false);
        setEditorError(err instanceof Error ? err.message : "Anlegen fehlgeschlagen.");
      });
  };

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
          setState(s);
          setPicker(false);
          // Neuer Root: alte Liste/Selektion sofort weg, bis die neue Liste steht.
          selectedRef.current = null;
          setSelected(null);
          setEditMode(false);
          setFilter("");
          setFiles(null);
          if (location.hash.startsWith("#/notizen/datei/")) location.hash = "#/notizen";
        }}
      />
    );
  }

  const current = files?.find((f) => f.path === selected) ?? null;
  return (
    <div class="vault-pane" data-testid="vault-pane">
      <VaultToolbar state={state} newName={newName} creating={creating} filter={filter} onNewName={setNewName} onFilter={setFilter} onCreate={create} onChangeFolder={() => void leaveEditor(() => setPicker(true))} />
      {editorError && <div class="files-error" role="alert">{editorError}</div>}
      {truncated && <div class="graph-banner">{tv("vault.list_capped")}</div>}
      <div class="vault-body">
        <VaultNoteList files={filtered} selected={selected} filter={filter} onOpen={openFile} />
        {selected && (
          <div class="vault-file">
            <div class="vault-file-head">
              <Button class="vault-back" size="sm" variant="subtle" onClick={showList} disabled={leaving || (editMode && dirty && !online)}>{tv("vault.back_to_list")}</Button>
              <strong class="vault-file-name" title={selected}>{selected.split("/").pop()}</strong>
              <Button title={tv("vault.file_in_own_window")} aria-label={tv("vault.file_in_own_window")} onClick={() => void vaultFrame.openPopout({ kind: "vault", path: selected })}>
                <span aria-hidden="true">⧉</span><span class="vault-popout-text">{tv("vault.own_window")}</span>
              </Button>
              <span class="vault-file-actions">
                {current?.editable && (
                  <>
                    {editMode ? (
                      <Button onClick={() => void leaveEditor(() => setEditMode(false))} disabled={leaving || (dirty && !online)}>{tv("vault.view")}</Button>
                    ) : (
                      <Button onClick={() => void enterEdit(selected)}>{tv("vault.edit")}</Button>
                    )}
                  </>
                )}
                <Button data-testid="vault-copy" onClick={() => void kopie.copy(selected)}>{kopie.label}</Button>
              </span>
            </div>
            {editMode ? (
              <div class="vault-editor">
                {stale && <div class="files-error" role="alert">{tv("vault.note_changed")}</div>}
                {!online && <div class="graph-banner">{tv("vault.offline_locked")}</div>}
                <textarea
                  class="vault-textarea"
                  spellcheck={false}
                  readOnly={leaving}
                  value={text}
                  onInput={(e) => scheduleSave((e.target as HTMLTextAreaElement).value)}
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
