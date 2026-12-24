import { useEffect, useState } from "preact/hooks";
import { type ApprovalRequest } from "../domain/hub-dto.ts";
import { type SessionAwareApi } from "../application/ports.ts";
import { usePendingApprovals } from "../application/use-session-data.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * T7.2: what this session waits for — a tool the provider wants to run, a
 * question it asks, a prompt behind the hub gate — right above the input,
 * decided without leaving the session.
 */
export function SessionApprovals({ sessionId, api, changeSeq, live }: { sessionId: string; api: SessionAwareApi; changeSeq: number; live: boolean }) {
  const sessionFrame = useSessionFrame();
  const ApprovalCard = sessionFrame.approvals.ApprovalCard;
  const { items, reload } = usePendingApprovals(api, sessionId, changeSeq, live);
  if (items.length === 0) return null;
  return (
    <div class="session-approvals">
      {items.map((req) => (
        <ApprovalCard key={req.id} req={req} onDecided={reload} api={api} />
      ))}
    </div>
  );
}
