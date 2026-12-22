import { t } from "../../../shared/i18n/index.ts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { useApprovalQueue } from "../application/use-approval-queue.ts";
import { ApprovalCard } from "./ApprovalCard.tsx";
import { tApprovals } from "../i18n.ts";

/**
 * T2.6: globale Inbox für pending write/destructive (ADR-0007).
 * Gruppierung zeitbasiert: offen vs. kürzlich entschieden vs. älter.
 */
export function ApprovalQueuePane() {
  const { items, unsupported, reload } = useApprovalQueue();

  if (unsupported) {
    return <EmptyState text={tApprovals("approvals.approval_queue_unconfigured")} />;
  }
  if (items === null) return <EmptyState text={t("common.loading")} />;

  const now = Date.now();
  const pending = items.filter((i) => i.status === "pending");
  const recent = items.filter(
    (i) => i.status !== "pending" && i.decidedAt && now - new Date(i.decidedAt).getTime() < 10 * 60_000,
  );
  const older = items.filter((i) => !pending.includes(i) && !recent.includes(i)).slice(0, 20);

  return (
    <div>
      <h2 class="approval-group-heading">
        {tApprovals("approvals.waiting_for_you")}
        {pending.length})
      </h2>
      {pending.length === 0 ? (
        <div class="ui-empty">{tApprovals("approvals.no_open")}</div>
      ) : (
        pending.map((r) => <ApprovalCard key={r.id} req={r} onDecided={reload} />)
      )}

      {recent.length > 0 && (
        <>
          <h2 class="approval-group-heading">{tApprovals("approvals.recently_decided")}</h2>
          {recent.map((r) => (
            <ApprovalCard key={r.id} req={r} onDecided={reload} />
          ))}
        </>
      )}

      {older.length > 0 && (
        <>
          <h2 class="approval-group-heading">{tApprovals("approvals.older")}</h2>
          {older.map((r) => (
            <ApprovalCard key={r.id} req={r} onDecided={reload} />
          ))}
        </>
      )}
    </div>
  );
}
