import { t } from "../../../shared/i18n/index.ts";
import type { ToolAssessment } from "../application/ports.ts";

const RISK_TEXT: Record<ToolAssessment["toolRisk"], string> = {
  READ_ONLY: t("approvals.reads_only"),
  LOCAL_WRITE: t("approvals.writes_local"),
  DESTRUCTIVE: t("approvals.risk_destructive"),
  EXFILTRATION: t("approvals.risk_outbound"),
};
const GATE_TEXT: Record<ToolAssessment["securityGate"], string> = {
  CLEAN: t("approvals.risk_benign"),
  WARNING: t("approvals.look_closer"),
  CRITICAL_BLOCK: t("approvals.risk_critical"),
};
const SOURCE_TEXT: Record<ToolAssessment["source"], string> = {
  model: t("common.model"),
  rules: t("approvals.source_rules"),
  fallback: t("approvals.source_stricter"),
};

/** T7.9: Laya-Label — Hinweis für den Menschen, nie eine Entscheidung. */
export function AssessmentBadge({ a }: { a: ToolAssessment }) {
  const conf = a.confidence.securityGate !== null ? ` · ${Math.round(a.confidence.securityGate * 100)} %` : "";
  return (
    <div class={`assessment gate-${a.securityGate}`} title={a.notes.join(" · ")}>
      <span class="assessment-gate">
        {t("approvals.laya_colon")} {GATE_TEXT[a.securityGate]}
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
