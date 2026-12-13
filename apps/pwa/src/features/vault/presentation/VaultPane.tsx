import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { VaultFile, VaultState } from "@ancientvoid/contracts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { filterNotes } from "../domain/filter-notes.ts";
import { formatBytes } from "../domain/format-bytes.ts";
import {
  openPopout,
  openWorkspaceContent,
  renderVaultFileViewer,
  vaultApi,
  vaultCopyText,
  vaultHashes,
} from "../application/frame.ts";
import { tv } from "../i18n.ts";
import { VaultPicker } from "./VaultPicker.tsx";

const AUTOSAVE_MS = 600;
/** Wie lange die Kopier-Taste ihre Rückmeldung zeigt (wie die Chat-Kopiertaste). */
const COPY_FEEDBACK_MS = 1500;

type CopyState = "" | "ok" | "fail" | "large" | "binary";

/** Nutzerwunsch 29.11.2026: den Inhalt einer Datei kopieren — auf dem Handy gibt es kein
 * „alles markieren“ über den Dateiinhalt. Im Editor ist der Text im Fenster der Stand (auch
 * was noch nicht gespeichert ist); in der Ansicht liest der Hub die Datei. Binärdateien und
 * alles über 1 MiB (`VaultRead.text === null`) sagen das ehrlich, statt Müll zu kopieren. */
function useVaultCopy(editMode: boolean, textRef: { current: string }, onError: (message: string) => void) {
  const [state, setState] = useState<CopyState>("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const flash = (next: CopyState) => {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(""), COPY_FEEDBACK_MS);
  };
  const copy = async (path: string) => {
    let body: string;
    if (editMode) body = textRef.current;
    else {
      try {
        const api = vaultApi();
        const meta = await api.fileMeta(path);
        if (meta.family !== "text") return flash("binary");
        const read = await api.read(path);
        if (read.text === null) return flash("large");
        body = read.text;
      } catch (err) {
        onError(err instanceof Error ? err.message : "Datei nicht lesbar.");
        return;
      }
    }
    flash((await vaultCopyText(body)) ? "ok" : "fail");
  };
  const label =
    state === "ok" ? tv("vault.copied")
    : state === "fail" ? tv("vault.not_allowed")
    : state === "large" ? tv("vault.copy_too_large")
    : state === "binary" ? tv("vault.copy_binary")
    : tv("vault.copy");
  return { label, copy };
}

/**
 * EPIC-P49 (ADR-0063): Knowledge Vault — Notizen des Menschen in einem gewählten Ordner.
 * Suche nach Dateiname; Markdown mit debounced Auto-Save (kein manueller Speichern-Button).
 */
export function VaultPane({ initialFile = null }: { initialFile?: string | null }) {
  const api = vaultApi();
  const hashes = vaultHashes();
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
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const savedText = useRef("");
  const textRef = useRef(text);
  const revisionRef = useRef("");
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const kopie = useVaultCopy(editMode, textRef, setEditorError);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const reloadState = () => {
    api
      .state()
      .then((s) => {
        setState(s);
        setLoadError("");
        setPicker(!s.configured);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Vault-Status nicht erreichbar."));
  };
  useEffect(reloadState, [api]);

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
    api
      .files()
      .then((l) => {
        setFiles(l.files);
        setTruncated(l.truncated);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Vault-Liste nicht erreichbar."));
  };
  useEffect(reloadFiles, [api, state?.configured, state?.root]);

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
    if (!edit && openWorkspaceContent({ sessionId: "", content: { kind: "page", page: "vault", vaultFile: path, hash: hashes.vaultFile(path) } })) return;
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
    if (!openWorkspaceContent({ sessionId: "", content: { kind: "page", page: "vault", hash } })) location.hash = hash;
  });

  const enterEdit = (path: string) => {
    api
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
    const request = api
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
    api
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
      <div class="vault-toolbar">
        <div class="vault-head">
          <span class="vault-title" title={state.root ?? undefined}>📂 {state.label}</span>
          <Button size="sm" variant="subtle" onClick={() => void leaveEditor(() => setPicker(true))}>{tv("vault.change_folder")}</Button>
        </div>
        <div class="vault-new">
          <input
            type="text"
            placeholder={tv("vault.new_note_md")}
            aria-label={tv("vault.new_note")}
            value={newName}
            onInput={(e) => setNewName((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
          <Button onClick={create} disabled={creating || newName.trim() === ""}>{tv("vault.create")}</Button>
        </div>
        <div class="vault-search">
          <input
            type="search"
            placeholder={tv("vault.search_note2")}
            aria-label={tv("vault.search_note")}
            data-testid="vault-search"
            value={filter}
            onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
          />
        </div>
      </div>
      {editorError && <div class="files-error" role="alert">{editorError}</div>}
      {truncated && <div class="graph-banner">{tv("vault.list_capped")}</div>}
      <div class="vault-body">
        <ul
          class="vault-list"
          role="list"
          onKeyDown={(e) => {
            // EPIC-P51 T51.6: Roving — ↑/↓ bewegen den Fokus zwischen den Notizen.
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button.vault-row")];
            const idx = rows.findIndex((r) => r === document.activeElement);
            if (idx === -1) return;
            const next = rows[idx + (e.key === "ArrowDown" ? 1 : -1)];
            if (!next) return;
            e.preventDefault();
            next.focus();
          }}
        >
          {(filtered ?? []).map((f) => (
            <li key={f.path}>
              <button
                type="button"
                class={`vault-row${selected === f.path ? " active" : ""}`}
                onClick={() => openFile(f.path)}
              >
                <span class="vault-name">{f.path.includes("/") ? <span class="dim">{f.path.slice(0, f.path.lastIndexOf("/") + 1)}</span> : null}{f.path.split("/").pop()}</span>
                <span class="dim vault-meta">{f.editable ? "" : "Ansehen · "}{formatBytes(f.bytes)}</span>
              </button>
            </li>
          ))}
          {filtered !== null && filtered.length === 0 && <EmptyState text={filter.trim() ? "keine Treffer" : "noch keine Dateien — lege eine Notiz an"} />}
        </ul>
        {selected && (
          <div class="vault-file">
            <div class="vault-file-head">
              <Button class="vault-back" size="sm" variant="subtle" onClick={showList} disabled={leaving || (editMode && dirty && !online)}>{tv("vault.back_to_list")}</Button>
              <strong class="vault-file-name" title={selected}>{selected.split("/").pop()}</strong>
              <Button title={tv("vault.file_in_own_window")} aria-label={tv("vault.file_in_own_window")} onClick={() => void openPopout({ kind: "vault", path: selected })}>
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
              renderVaultFileViewer({ path: selected })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
