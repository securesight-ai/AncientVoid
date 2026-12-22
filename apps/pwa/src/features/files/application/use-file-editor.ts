import { useEffect, useState } from "preact/hooks";
import { FILE_EDIT_MAX_BYTES, type FileMeta } from "@ancientvoid/contracts";
import { tFiles } from "../i18n.ts";
import type { FilesApi } from "./ports.ts";

/** Text einer lokalen Datei laden und gebunden an die Revision zurückschreiben; ungespeicherte Änderungen warnen beim Verlassen. */
export function useFileEditor(api: FilesApi, target: string, path: string, meta: FileMeta, online: boolean, onSaved: () => void) {
  const [original, setOriginal] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = original !== null && text !== original;

  useEffect(() => {
    let alive = true;
    api
      .codeRange(target, path, { offset: 0, length: FILE_EDIT_MAX_BYTES, rev: meta.revision, as: "text", encoding: meta.encoding })
      .then((range) => {
        if (!alive) return;
        if (!range.eof || range.text === null) throw new Error(tFiles("files.edit_load_failed"));
        const content = range.text.replace(/\r\n?/g, "\n");
        setOriginal(content);
        setText(content);
      })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : tFiles("files.edit_load_failed")); });
    return () => {
      alive = false;
    };
  }, [target, path, meta.revision, meta.encoding]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    if (!dirty || busy || !online) return;
    setBusy(true);
    setError("");
    try {
      await api.saveText(target, path, meta.revision, text);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : tFiles("files.edit_save_failed"));
    } finally {
      setBusy(false);
    }
  }

  return { original, text, setText, error, busy, dirty, save };
}
