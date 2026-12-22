import { useHistoricalFile } from "../application/use-file-loaders.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { tFiles } from "../i18n.ts";

/**
 * BUG-0191: Datei-Inhalt einer Git-Revision (nicht Worktree).
 * Read-only; gelöschte Pfade kommen über Parent-Fallback vom Server.
 */
export function HistoricalBlobView({
  target,
  path,
  sha,
  hostId = null,
}: {
  target: string;
  path: string;
  sha: string;
  hostId?: string | null;
}) {
  const filesFrame = useFilesFrame();
  const api = filesFrame.apiFor(hostId);
  const { file, error } = useHistoricalFile(api, target, path, sha);

  if (error) return <div class="files-error" role="alert" data-testid="historical-blob-error">{error}</div>;
  if (!file) return <div class="ui-empty">{tFiles("files.loading_history")}</div>;

  return (
    <div class="file-viewer historical-blob" data-testid="historical-blob-view">
      <div class="file-viewer-head">
        <span class="mono file-viewer-path" title={file.path}>{file.path}</span>
        <span class="dim">{file.language} · {file.bytes} B · {file.lines} {tFiles("files.lines")}</span>
      </div>
      <div class="dim file-note" data-testid="historical-blob-banner" role="status">
        {tFiles("files.history_at")} {sha.slice(0, 7)} {tFiles("files.revision_state")}
        {file.truncated ? " · Inhalt gekappt" : ""}
        {file.binary ? " · Binärdatei (kein Text)" : ""}
      </div>
      {file.binary ? (
        <div class="ui-empty">{tFiles("files.binary_no_preview")}</div>
      ) : (
        <pre class="historical-blob-source mono" data-testid="historical-blob-source">{file.content}</pre>
      )}
    </div>
  );
}
