import { t } from "../../../shared/i18n/index.ts";
import { useBudgetTopUp } from "../application/use-budget-top-up.ts";
import { Button, Card } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";

/**
 * T1.6-4 — every row here has a named, real source (EPIC-P1.6 §3.3); "Tests"
 * has none today (no adapter emits a structured pass/fail signal, only free
 * text inside tool_result payloads) and says so instead of guessing (R9.7).
 * Kontingent-Wirkung is deliberately the adapter's CURRENT account-wide
 * snapshot, not a per-session before/after delta — computing a true delta
 * needs a "usage at session start" capture that doesn't exist yet; showing
 * the current snapshot honestly labeled beats a half-built delta.
 */
/**
 * T2.7 (EPIC-P2 §3 "Budget-Top-up (write-Klasse)") — shown only on a
 * session parked FOR BUDGET (ADR-0008's parkReason, never a manual park).
 * Success message differs depending on whether this hub gates it behind
 * an approval (still pending) or applied it immediately.
 */
export function BudgetTopUp({ sessionId, currentBudgetUsd }: { sessionId: string; currentBudgetUsd: number | null }) {
  const { amount, setAmount, busy, message, submit } = useBudgetTopUp(sessionId, currentBudgetUsd);

  return (
    <Card style="margin: 10px 0; display: grid; gap: 8px">
      <div>{tSession("session.paused_for_budget")}</div>
      <div style="display: flex; gap: 8px; align-items: center">
        <input
          type="number"
          step="0.01"
          min="0"
          value={amount}
          onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
          style="width: 100px"
        />
        <span>{tSession("session.budget_example")}</span>
      </div>
      <Button  aria-busy={busy} onClick={submit} disabled={busy} variant="primary" class={busy ? "busy" : undefined}>
        {busy ? t("common.loading_dots") : tSession("session.budget_top_up")}
      </Button>
      {message && <div class="dim" style="font-size: calc(12px * var(--font-scale, 1))">{message}</div>}
    </Card>
  );
}
