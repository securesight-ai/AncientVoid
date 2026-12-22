import type { FileMeta } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { useFileEditor } from "../application/use-file-editor.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

export function TextFileEditor({ target, path, meta, online, onCancel, onSaved }: {
  target: string; path: string; meta: FileMeta; online: boolean;
  onCancel: () => void; onSaved: () => void;
}) {
  const filesFrame = useFilesFrame();
  const { original, text, setText, error, busy, dirty, save } = useFileEditor(filesFrame.apiFor(null), target, path, meta, online, onSaved);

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
