import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { FILE_EDIT_MAX_BYTES, type DiagnosticsResult, type FileMeta } from "@ancientvoid/contracts";
import { useFilesFrame } from "../application/frame-context.ts";
import { metaSummary } from "../domain/files-model.ts";
import { DiagnosticsPanel } from "./DiagnosticsPanel.tsx";
import { FeedbackPanel } from "./FeedbackPanel.tsx";
import { renderKindOf } from "../domain/render-kind.ts";
import { RenderedView } from "./RenderedViews.tsx";
import { DownloadButton, HexPages, MediaPreview } from "./viewer-parts.tsx";
import { SourceView, type Jump } from "./SourceView.tsx";
import { TextFileEditor } from "./TextFileEditor.tsx";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

type Mode = "preview" | "rendered" | "source" | "hex";

/** Datei-Ansichten lesen immer gegen eine feste Revision (ADR-0058). */
export function FileViewer({
  target,
  path,
  hostId = null,
  sessionId = null,
  onChangedOnDisk,
  displayName,
  source = "workspace",
  compact = false,
  initialMode,
}: {
  target: string;
  path: string;
  hostId?: string | null;
  sessionId?: string | null;
  onChangedOnDisk?: () => void;
  /** EPIC-P92: Name eines Anhangs — er liegt unter seiner Id, angezeigt und gespeichert wird sein Name. */
  displayName?: string | null;
  /** EPIC-P92: ein Anhang hat keinen Dateibaum, keine Diagnose, kein Datei-Feedback. */
  source?: "workspace" | "attachment";
  /** Notizen (EPIC-P49): Name und Diagnose entfallen, der Aufrufer zeigt sie schon. */
  compact?: boolean;
  /** EPIC-P92: Ergebnis-Karten öffnen einen Bericht gerendert statt im Quelltext (gilt nur, wenn die Datei eine gerenderte Ansicht hat). */
  initialMode?: "rendered";
}) {
  const filesFrame = useFilesFrame();
  const angezeigt = displayName ?? path;
  const api = filesFrame.apiFor(hostId);
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [mode, setMode] = useState<Mode>("source");
  const [editing, setEditing] = useState(false);
  const [reload, setReload] = useState(0);
  const [diag, setDiag] = useState<DiagnosticsResult | null>(null);
  const [jump, setJump] = useState<Jump | null>(null);
  const [showDiag, setShowDiag] = useState(false);
  /** `compact`: die Suche im Text klappt hinter diesem Schalter auf (SourceView zeigt sie nur dann). */
  const [find, setFind] = useState(false);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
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

  useEffect(() => {
    let alive = true;
    setMeta(null);
    setError("");
    setStale(false);
    setDiag(null);
    setFind(false);
    setEditing(false);
    api
      .codeMeta(target, path)
      .then((m) => {
        if (!alive) return;
        setMeta(m);
        const kind = renderKindOf(m, displayName);
        if (kind && (kind === "markdown" || initialMode === "rendered" || m.family !== "text")) setMode("rendered");
        else setMode(m.family === "text" ? "source" : m.family === "binary" ? "hex" : "preview");
      })
      .catch((err) => alive && setError(err instanceof Error ? err.message : "Datei nicht lesbar"));
    return () => {
      alive = false;
    };
  }, [target, path, reload, hostId, displayName, initialMode]);

  const markStale = () => {
    setStale(true);
    onChangedOnDisk?.();
  };

  const reloadFile = () => {
    setMeta(null);
    setEditing(false);
    setReload((n) => n + 1);
  };

  if (error) return <div class="files-error" role="alert">{error}</div>;
  if (!meta) return <EmptyState text={t("common.loading")} />;
  const kind = renderKindOf(meta, displayName);
  const local = !hostId;
  const canEdit = local && source === "workspace" && /^(session|project)=/.test(target) &&
    meta.family === "text" && meta.encoding !== "binary" && meta.eol !== "mixed" && meta.bytes <= FILE_EDIT_MAX_BYTES;
  const canPreview = meta.family === "image" || meta.family === "pdf" || meta.family === "audio" || meta.family === "video";
  return (
    <div class="file-viewer" data-testid="file-viewer">
      <div class="file-viewer-head">
        {!compact && (
          <>
            <span class="mono file-viewer-path" title={angezeigt}>{angezeigt}</span>
            <span class="dim">{metaSummary(meta)}</span>
          </>
        )}
        {!editing && <span class="file-viewer-modes" role="group" aria-label={tFiles("files.view")}>
          {kind && <Chip  onClick={() => setMode("rendered")} active={mode === "rendered"}>{tFiles("files.view")}</Chip>}
          {canPreview && <Chip  onClick={() => setMode("preview")} active={mode === "preview"}>{tFiles("files.preview")}</Chip>}
          {meta.family === "text" && <Chip  onClick={() => setMode("source")} active={mode === "source"}>{tFiles("files.text")}</Chip>}
          <Chip  onClick={() => setMode("hex")} active={mode === "hex"}>{tFiles("files.hex")}</Chip>
          {compact && meta.family === "text" && mode === "source" && <Chip onClick={() => setFind(!find)} active={find}>{tFiles("files.find")}</Chip>}
          {!compact && meta.family === "text" && local && source === "workspace" && <Chip  aria-pressed={showDiag} onClick={() => setShowDiag(!showDiag)} active={showDiag}>{tFiles("files.diagnose")}</Chip>}
          {canEdit && <Chip disabled={!online || stale} onClick={() => setEditing(true)}>{tFiles("files.edit")}</Chip>}
          <DownloadButton api={api} target={target} meta={meta} name={angezeigt.split("/").pop() ?? angezeigt} />
        </span>}
      </div>
      {editing ? <TextFileEditor key={`${target}:${path}:${meta.revision}`} target={target} path={path} meta={meta} online={online} onCancel={() => setEditing(false)} onSaved={reloadFile} /> : <>
      {(!compact || !online) && (
        <div class="dim file-note" data-testid="file-freshness" role="status">
          {!compact && (
            <>
              {tFiles("files.file_as_of")} {new Date(meta.mtimeMs).toLocaleString("de-DE")} {tFiles("files.revision_frag")} {meta.revision.slice(0, 8)}
            </>
          )}
          {!compact && !online && " · "}
          {!online && "offline — nur bereits geladene Abschnitte, weitere Bereiche folgen nach Reconnect"}
        </div>
      )}
      {stale && (
        <div class="files-stale" role="alert">
          {tFiles("files.file_changed")}{" "}
          <Button onClick={reloadFile}>{tFiles("files.reload")}</Button>
        </div>
      )}
      {!compact && showDiag && meta.family === "text" && local && source === "workspace" && (
        <DiagnosticsPanel api={api} target={target} meta={meta} result={diag} onResult={setDiag} onJump={(line, column) => { setMode("source"); setJump({ line, column, nonce: Date.now() }); }} />
      )}
      {mode === "source" && meta.family === "text" && <SourceView api={api} target={target} meta={meta} onStale={markStale} diagnostics={diag} jump={jump} compact={compact} toolsOpen={find} />}
      {mode === "rendered" && kind && <RenderedView api={api} target={target} meta={meta} kind={kind} onStale={markStale} />}
      {mode === "hex" && <HexPages api={api} target={target} meta={meta} onStale={markStale} />}
      {mode === "preview" && canPreview && <MediaPreview api={api} target={target} meta={meta} onUnplayable={() => setMode("hex")} />}
      {!compact && source === "workspace" && <FeedbackPanel api={api} sessionId={local ? sessionId : null} />}
      </>}
    </div>
  );
}
