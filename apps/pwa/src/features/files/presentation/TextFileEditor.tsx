import { FILE_EDIT_MAX_BYTES, type FileMeta } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

export function TextFileEditor({ target, path, meta, online, onCancel, onSaved }: {
  target: string; path: string; meta: FileMeta; online: boolean;
  onCancel: () => void; onSaved: () => void;
}) {
  const filesFrame = useFilesFrame();
  const [original, setOriginal] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = original !== null && text !== original;
  const api = filesFrame.apiFor(null);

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

  return (
    <div class="file-editor">
      {error && <div class="files-error" role="alert">{error}</div>}
      {original === null && !error && <EmptyState text={t("common.loading")} />}
      {original !== null && <textarea class="mono" aria-label={tFiles("files.edit_content")} value={text} readOnly={busy} spellcheck={false} onInput={(event) => setText(event.currentTarget.value)} />}
      <div class="file-editor-actions">
        <Button disabled={busy} onClick={() => { if (!dirty || window.confirm(tFiles("files.edit_discard"))) onCancel(); }}>{t("common.cancel")}</Button>
        <Button disabled={!dirty || busy || !online} onClick={() => void save()}>{t("common.save")}</Button>
      </div>
    </div>
  );
}
