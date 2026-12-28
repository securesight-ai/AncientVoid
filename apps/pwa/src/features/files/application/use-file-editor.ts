import { useEffect, useRef, useState } from "preact/hooks";
import { FILE_EDIT_MAX_BYTES, type FileMeta, type FormatResult } from "@ancientvoid/contracts";
import { tFiles } from "../i18n.ts";
import type { FileDraftStore, FilesApi } from "./ports.ts";

type Version = { text: string; revision: string };

const isConflict = (err: unknown) => (err as { status?: number } | null)?.status === 409;

/**
 * Text einer lokalen Datei laden und gebunden an die Revision zurückschreiben; ungespeicherte Änderungen
 * warnen beim Verlassen. EPIC-P128 T128.5: Ändert sich die Datei anderswo, bleiben beide Fassungen:
 * die eigene im Editor, die fremde in `theirs`, bis die Person entscheidet.
 * T128.21: Speichern prüft JSON und Python und hält eine saubere Datei sauber. Folgte sie den Regeln vorher
 * nicht, formatiert nur der Knopf, damit eine kleine Änderung nicht die ganze Datei umbaut.
 */
export function useFileEditor(api: FilesApi, drafts: FileDraftStore, target: string, path: string, meta: FileMeta, online: boolean, onSaved: () => void) {
  const [base, setBase] = useState<Version | null>(null);
  const [theirs, setTheirs] = useState<Version | null>(null);
  const [text, setTextState] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Letztes Ergebnis von „Formatieren“ oder ein Syntaxfehler, der das Speichern angehalten hat. */
  const [check, setCheck] = useState<FormatResult | null>(null);
  const [beforeFormat, setBeforeFormat] = useState<string | null>(null);
  const alive = useRef(true);
  const key = `${target}:${path}`;
  const dirty = base !== null && text !== base.text;

  const load = async (from: Pick<FileMeta, "revision" | "encoding">): Promise<Version> => {
    const range = await api.codeRange(target, path, { offset: 0, length: FILE_EDIT_MAX_BYTES, rev: from.revision, as: "text", encoding: from.encoding });
    if (!range.eof || range.text === null) throw new Error(tFiles("files.edit_load_failed"));
    return { text: range.text.replace(/\r\n?/g, "\n"), revision: from.revision };
  };

  useEffect(() => {
    alive.current = true;
    load(meta)
      .then((current) => {
        if (!alive.current) return;
        const draft = drafts.read(key);
        setBase(current);
        setTextState(draft?.text ?? current.text);
        // Der Entwurf stammt von einem älteren Stand: erst vergleichen, dann speichern.
        if (draft && draft.revision !== current.revision && draft.text !== current.text) setTheirs(current);
      })
      .catch((err) => { if (alive.current) setError(err instanceof Error ? err.message : tFiles("files.edit_load_failed")); });
    return () => {
      alive.current = false;
    };
  }, [target, path, meta.revision, meta.encoding]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setText = (next: string) => {
    setTextState(next);
    setCheck(null);
    setBeforeFormat(null);
    if (base) drafts.write(key, next === base.text ? null : { text: next, revision: base.revision });
  };

  const discard = () => drafts.write(key, null);

  /** Formatiert den Text im Editor; gespeichert wird erst mit „Speichern“. `trust` gibt vorher das Projekt frei. */
  async function format(trust = false) {
    if (!base || busy || !online || theirs) return;
    setBusy(true);
    setError("");
    try {
      if (trust) await api.diagnosticsSetTrust(target, true);
      const result = await api.formatText(target, path, text, base.text);
      if (result.state === "ok" && result.text !== null && result.text !== text) {
        setText(result.text);
        setBeforeFormat(text);
      }
      setCheck(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : tFiles("files.format_failed"));
    } finally {
      setBusy(false);
    }
  }

  const undoFormat = () => { if (beforeFormat !== null) setText(beforeFormat); };

  /** `anyway`: trotz Syntaxfehler und unformatiert speichern. */
  async function save(anyway = false) {
    if (!base || !dirty || busy || !online || theirs) return;
    setBusy(true);
    setError("");
    try {
      let next = text;
      if (!anyway) {
        // Fällt die Prüfung aus, darf das Speichern daran nicht scheitern.
        const result = await api.formatText(target, path, text, base.text).catch(() => null);
        if (result?.state === "syntax") return setCheck(result);
        if (result?.state === "ok" && result.text !== null && result.applyOnSave) next = result.text;
      }
      await api.saveText(target, path, base.revision, next);
      discard();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : tFiles("files.edit_save_failed"));
      if (isConflict(err)) {
        try {
          const current = await load(await api.codeMeta(target, path));
          setTheirs(current);
          setError("");
        } catch {
          // Datei weg oder nicht mehr lesbar: die Meldung des Speicherns bleibt stehen, der Entwurf auch
        }
      }
    } finally {
      setBusy(false);
    }
  }

  /** Eigene Fassung behalten: sie gilt ab jetzt gegenüber dem neuen Stand, gespeichert wird erst mit „Speichern“. */
  const keepMine = () => {
    if (!theirs) return;
    setBase(theirs);
    setTheirs(null);
    drafts.write(key, text === theirs.text ? null : { text, revision: theirs.revision });
  };

  const takeTheirs = () => {
    if (!theirs) return;
    setBase(theirs);
    setTextState(theirs.text);
    setTheirs(null);
    discard();
  };

  return { original: theirs?.text ?? base?.text ?? null, text, setText, error, busy, dirty, save, discard, check, format, undoFormat: beforeFormat === null ? null : undoFormat, conflict: theirs !== null, keepMine, takeTheirs };
}
