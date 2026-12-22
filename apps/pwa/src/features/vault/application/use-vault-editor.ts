import { useEffect, useRef, useState } from "preact/hooks";
import { formatBytes } from "../domain/format-bytes.ts";
import { useVaultFrame } from "./frame-context.ts";
import { useVaultCopy } from "./use-vault-copy.ts";

const AUTOSAVE_MS = 600;

/** Auswahl, Editor und debounced Auto-Save einer Notiz (kein manueller Speichern-Button).
 * `online`: offline bleibt der Editor gesperrt, ein Speichern scheitert still. */
export function useVaultEditor(initialFile: string | null, online: boolean) {
  const vaultFrame = useVaultFrame();
  const { api, hashes } = vaultFrame;
  const [selected, setSelected] = useState<string | null>(initialFile);
  const [editMode, setEditMode] = useState(false);
  const [text, setText] = useState("");
  const [editorError, setEditorError] = useState("");
  const [stale, setStale] = useState(false);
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
  }, [initialFile]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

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
    const request = (async () => {
      try {
        const r = await api.save(path, body, revisionRef.current);
        if (selectedRef.current !== path) return false;
        revisionRef.current = r.revision;
        savedText.current = body;
        setDirty(textRef.current !== body);
        setStale(false);
        setEditorError("");
        return true;
      } catch (err) {
        if (selectedRef.current === path) {
          if (err instanceof Error && err.message.includes("geändert")) setStale(true);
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
      if (!online) return;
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
      textRef.current = r.text;
      savedText.current = r.text;
      revisionRef.current = r.revision;
      setText(r.text);
      setEditMode(true);
      setEditorError("");
      setStale(false);
      setDirty(false);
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

  /** Neuer Root: Auswahl sofort weg. */
  const clearSelection = () => {
    selectedRef.current = null;
    setSelected(null);
    setEditMode(false);
    if (location.hash.startsWith("#/notizen/datei/")) location.hash = "#/notizen";
  };

  return {
    selected, editMode, text, editorError, stale, saving, dirty, leaving,
    setEditorError, setEditMode, openFile, showList, enterEdit, leaveEditor, scheduleSave, clearSelection,
    copy: kopie.copy, copyLabel: kopie.label,
  };
}
