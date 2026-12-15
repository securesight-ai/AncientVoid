import { Sheet } from "../../../shared/ui/index.ts";
import type { ForgeTraceView } from "../application/ports.ts";
import { formatForgeTime, shortSha } from "../domain/status.ts";
import { tForge } from "../i18n.ts";

export function ForgeTraceSheet({
  trace,
  onClose,
}: {
  trace: ForgeTraceView;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} label={tForge("forge.job_trace")} variant="modal" testid="modal" class="fp-trace-dialog">
      <h3>{tForge("forge.trace_job")} {trace.jobId}{trace.truncated ? " (gekürzt)" : ""}</h3>
      <div class="dim">{tForge("forge.fetch")} {formatForgeTime(trace.fetchedAt)} · {(trace.sizeBytes / 1024).toFixed(1)} {tForge("forge.kb_sha")} {shortSha(trace.sha)}</div>
      <pre class="mono fp-trace">{trace.preview}</pre>
      <div class="fp-row right">
        <button class="fp-btn" onClick={onClose}>{tForge("forge.close")}</button>
      </div>
    </Sheet>
  );
}
