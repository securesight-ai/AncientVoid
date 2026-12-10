import { FILE_EDIT_MAX_BYTES, type FileMeta, type FileRange, type FileTextUpdate } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { t } from "../../shared/i18n/index.ts";
import { api as request } from "../../shared/session/http.ts";
import { Button, EmptyState } from "../../shared/ui/index.ts";

export function TextFileEditor({ target, path, meta, online, onCancel, onSaved }: {
  target: string; path: string; meta: FileMeta; online: boolean;
  onCancel: () => void; onSaved: () => void;
}) {
  const [original, setOriginal] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = original !== null && text !== original;
  const query = `${target}&path=${encodeURIComponent(path)}`;

  useEffect(() => {
    const abort = new AbortController();
    request<FileRange>(`/api/code/range?${query}&offset=0&length=${FILE_EDIT_MAX_BYTES}&rev=${meta.revision}&as=text&encoding=${meta.encoding}`, { signal: abort.signal })
      .then((range) => {
        if (abort.signal.aborted) return;
        if (!range.eof || range.text === null) throw new Error(t("files.edit_load_failed"));
        const content = range.text.replace(/\r\n?/g, "\n");
        setOriginal(content);
        setText(content);
      })
      .catch((err) => { if (!abort.signal.aborted) setError(err instanceof Error ? err.message : t("files.edit_load_failed")); });
    return () => abort.abort();
  }, [query, meta.revision, meta.encoding]);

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
      const update: FileTextUpdate = { revision: meta.revision, text };
      await request<void>(`/api/code/file?${query}`, { method: "PUT", body: JSON.stringify(update) });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("files.edit_save_failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="file-editor">
      {error && <div class="files-error" role="alert">{error}</div>}
      {original === null && !error && <EmptyState text={t("common.loading")} />}
      {original !== null && <textarea class="mono" aria-label={t("files.edit_content")} value={text} readOnly={busy} spellcheck={false} onInput={(event) => setText(event.currentTarget.value)} />}
      <div class="file-editor-actions">
        <Button disabled={busy} onClick={() => { if (!dirty || window.confirm(t("files.edit_discard"))) onCancel(); }}>{t("common.cancel")}</Button>
        <Button disabled={!dirty || busy || !online} onClick={() => void save()}>{t("common.save")}</Button>
      </div>
    </div>
  );
}
