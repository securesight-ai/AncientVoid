import { t } from "../../../shared/i18n/index.ts";
import type { ToolAssessment } from "../application/ports.ts";
import { tApprovals } from "../i18n.ts";

const RISK_TEXT: Record<ToolAssessment["toolRisk"], string> = {
  READ_ONLY: tApprovals("approvals.reads_only"),
  LOCAL_WRITE: tApprovals("approvals.writes_local"),
  DESTRUCTIVE: tApprovals("approvals.risk_destructive"),
  EXFILTRATION: tApprovals("approvals.risk_outbound"),
};
const GATE_TEXT: Record<ToolAssessment["securityGate"], string> = {
  CLEAN: tApprovals("approvals.risk_benign"),
  WARNING: tApprovals("approvals.look_closer"),
  CRITICAL_BLOCK: tApprovals("approvals.risk_critical"),
};
const SOURCE_TEXT: Record<ToolAssessment["source"], string> = {
  model: t("common.model"),
  rules: tApprovals("approvals.source_rules"),
  fallback: tApprovals("approvals.source_stricter"),
};

/** T7.9: Laya-Label — Hinweis für den Menschen, nie eine Entscheidung. */
export function AssessmentBadge({ a }: { a: ToolAssessment }) {
  const conf = a.confidence.securityGate !== null ? ` · ${Math.round(a.confidence.securityGate * 100)} %` : "";
  return (
    <div class={`assessment gate-${a.securityGate}`} title={a.notes.join(" · ")}>
      <span class="assessment-gate">
        {tApprovals("approvals.laya_colon")} {GATE_TEXT[a.securityGate]}
      </span>
      <span>{RISK_TEXT[a.toolRisk]}</span>
      <span class="dim">
        {SOURCE_TEXT[a.source]}
        {conf}
      </span>
      {a.notes.length > 0 && <span class="assessment-notes dim">{a.notes.slice(0, 3).join(" · ")}</span>}
    </div>
  );
}
