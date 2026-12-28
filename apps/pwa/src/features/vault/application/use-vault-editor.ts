import { useEffect, useRef, useState } from "preact/hooks";
import { copyName } from "../domain/copy-name.ts";
import { formatBytes } from "../domain/format-bytes.ts";
import { useVaultFrame } from "./frame-context.ts";
import { tv } from "../i18n.ts";
import { useVaultCopy } from "./use-vault-copy.ts";

const AUTOSAVE_MS = 600;
const COPY_ATTEMPTS = 5;

/** Die fremde Fassung; `text` ist null, wenn sie zu groß für den Editor ist. */
type Conflict = { text: string | null; revision: string };

/** Der Hub lehnt ein Speichern auf veralteter Revision mit 409 ab. */
const isConflict = (err: unknown) => (err as { status?: number } | null)?.status === 409;

/** Auswahl, Editor und debounced Auto-Save einer Notiz (kein manueller Speichern-Button).
 * `online`: offline ruht das Speichern, der Text bleibt als Entwurf auf dem Gerät und geht danach von selbst hinaus.
 * EPIC-P128 T128.6: Ändert sich die Notiz anderswo, ruht das Speichern und beide Fassungen bleiben, bis entschieden ist. */
export function useVaultEditor(initialFile: string | null, online: boolean, rootRef: { current: string | null }) {
  const vaultFrame = useVaultFrame();
  const { api, device, hashes } = vaultFrame;
  const [selected, setSelected] = useState<string | null>(initialFile);
  const [editMode, setEditMode] = useState(false);
  const [text, setText] = useState("");
  const [editorError, setEditorError] = useState("");
  const [conflict, setConflictState] = useState<Conflict | null>(null);
  const conflictRef = useRef<Conflict | null>(null);
  const setConflict = (next: Conflict | null) => {
    conflictRef.current = next;
    setConflictState(next);
  };
  const [draftKept, setDraftKept] = useState(false);
  const [copiedTo, setCopiedTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const savedText = useRef("");
  const textRef = useRef(text);
  const revisionRef = useRef("");
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const kopie = useVaultCopy(editMode, textRef, setEditorError);

  useEffect(() => {
    if (initialFile === selectedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    selectedRef.current = initialFile;
    setSelected(initialFile);
    setEditMode(false);
    setConflict(null);
  }, [initialFile]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const writeDraft = (body: string | null) => {
    const path = selectedRef.current;
    if (!path || !rootRef.current) return;
    setDraftKept(device.writeDraft(rootRef.current, path, body === null ? null : { text: body, revision: revisionRef.current }) && body !== null);
  };

  const saveLatest = async (): Promise<boolean> => {
    const path = selectedRef.current;
    if (!path || !online || conflictRef.current) return false;
    while (inFlight.current) {
      if (!(await inFlight.current) || selectedRef.current !== path) return false;
    }
    const body = textRef.current;
    if (body === savedText.current) return true;
    setSaving(true);
    // Eine zweite Änderung wartet auf die Revision des ersten Schreibvorgangs.
    const request = (async () => {
      try {
        const r = await api.save(path, body, revisionRef.current);
        if (selectedRef.current !== path) return false;
        revisionRef.current = r.revision;
        savedText.current = body;
        setDirty(textRef.current !== body);
        // Während des Schreibens Getipptes gehört ab jetzt zur neuen Revision.
        writeDraft(textRef.current === body ? null : textRef.current);
        setEditorError("");
        return true;
      } catch (err) {
        if (selectedRef.current === path) {
          const theirs = isConflict(err) ? await api.read(path).catch(() => null) : null;
          if (selectedRef.current !== path) return false;
          if (theirs) setConflict({ text: theirs.text, revision: theirs.revision });
          else setEditorError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
        }
        return false;
      } finally {
        inFlight.current = null;
        setSaving(false);
      }
    })();
    inFlight.current = request;
    return request;
  };

  /** Erst speichern (falls nötig), dann `next`; bleibt etwas ungespeichert, passiert nichts. */
  const leaveEditor = async (next: () => void) => {
    if (leaving) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (editMode && (inFlight.current || textRef.current !== savedText.current)) {
      if (!online || conflictRef.current) return;
      setLeaving(true);
      const saved = await saveLatest();
      setLeaving(false);
      if (!saved || textRef.current !== savedText.current) return;
    }
    next();
  };

  const enterEdit = async (path: string) => {
    try {
      const r = await api.read(path);
      if (selectedRef.current !== path) return;
      if (r.text === null) {
        setEditorError(`Datei zu groß für den Editor (${formatBytes(r.bytes)}) — Ansehen funktioniert.`);
        return;
      }
      const draft = rootRef.current ? device.readDraft(rootRef.current, path) : null;
      const body = draft?.text ?? r.text;
      textRef.current = body;
      savedText.current = r.text;
      revisionRef.current = r.revision;
      setText(body);
      setEditMode(true);
      setEditorError("");
      setCopiedTo("");
      setDirty(body !== r.text);
      setDraftKept(draft !== null);
      // Gleicher Stand: der Entwurf geht einfach hinaus. Neuer Stand: erst entscheiden.
      setConflict(draft && draft.revision !== r.revision && body !== r.text ? { text: r.text, revision: r.revision } : null);
      if (body !== r.text && !conflictRef.current) void saveLatest();
      else if (body === r.text) writeDraft(null);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : "Nicht lesbar.");
    }
  };

  const openFile = (path: string, edit = false) => void leaveEditor(() => {
    if (!edit && vaultFrame.openContent({ sessionId: "", content: { kind: "page", page: "vault", vaultFile: path, hash: hashes.vaultFile(path) } })) return;
    selectedRef.current = path;
    setSelected(path);
    setEditMode(false);
    setEditorError("");
    setConflict(null);
    setCopiedTo("");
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

  const scheduleSave = (nextText: string) => {
    textRef.current = nextText;
    setText(nextText);
    setDirty(nextText !== savedText.current);
    writeDraft(nextText === savedText.current ? null : nextText);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void saveLatest();
    }, AUTOSAVE_MS);
  };

  // Wieder online: der Entwurf geht ohne weiteren Tastendruck hinaus.
  useEffect(() => {
    if (online && editMode && textRef.current !== savedText.current) void saveLatest();
  }, [online]);

  /** Eigene Fassung auf dem neuen Stand speichern. */
  const keepMine = () => {
    const theirs = conflictRef.current;
    if (!theirs) return;
    if (theirs.text === textRef.current) return takeTheirs();
    revisionRef.current = theirs.revision;
    savedText.current = theirs.text ?? "";
    setConflict(null);
    writeDraft(textRef.current);
    void saveLatest();
  };

  const takeTheirs = () => {
    const theirs = conflictRef.current;
    if (!theirs) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    writeDraft(null);
    const body = theirs.text ?? "";
    textRef.current = body;
    savedText.current = body;
    revisionRef.current = theirs.revision;
    setText(body);
    setDirty(false);
    setConflict(null);
    if (theirs.text === null) setEditMode(false);
  };

  /** Eigene Fassung als neue Notiz ablegen, dann die andere übernehmen. Erst wenn die Kopie steht, weicht der eigene Text. */
  const keepBoth = async (onCopied: () => void) => {
    const path = selectedRef.current;
    const body = textRef.current;
    if (!path || !conflictRef.current || saving) return;
    setSaving(true);
    try {
      const copy = await createCopy(path);
      await api.save(copy, body, (await api.read(copy)).revision);
      if (selectedRef.current === path && textRef.current === body) takeTheirs();
      setEditorError("");
      setCopiedTo(copy);
      onCopied();
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : tv("vault.copy_failed"));
    } finally {
      setSaving(false);
    }
  };

  const createCopy = async (path: string): Promise<string> => {
    const now = new Date();
    for (let attempt = 0; ; attempt++) {
      try {
        return (await api.create(copyName(path, tv("vault.copy_suffix"), now, attempt))).path;
      } catch (err) {
        if (!isConflict(err) || attempt >= COPY_ATTEMPTS) throw err;
      }
    }
  };

  /** Liegt für die gewählte Notiz noch ungespeicherter Text auf dem Gerät? */
  const hasDraft = !editMode && selected !== null && rootRef.current !== null && device.readDraft(rootRef.current, selected) !== null;

  /** Neuer Root: Auswahl sofort weg. */
  const clearSelection = () => {
    selectedRef.current = null;
    setSelected(null);
    setEditMode(false);
    if (location.hash.startsWith("#/notizen/datei/")) location.hash = "#/notizen";
  };

  return {
    selected, editMode, text, editorError, conflict, draftKept, copiedTo, hasDraft, saving, dirty, leaving,
    setEditorError, setEditMode, openFile, showList, enterEdit, leaveEditor, scheduleSave, clearSelection, keepMine, takeTheirs, keepBoth,
    copy: kopie.copy, copyLabel: kopie.label,
  };
}
