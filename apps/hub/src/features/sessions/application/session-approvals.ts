/**
 * EPIC-P101 T101.20 — Gruppe Freigaben, Budget, Tool-Rechte (ADR-0146 §3.5).
 * Über Port ApprovalGate / BudgetGuard / ToolPermissions.
 */
import type { Ack, ToolPermissionPoll, ToolPermissionRequest } from "@ancientvoid/contracts";
import type { ApprovalFlow, AgentActionKind } from "./approval-flow.ts";
import type { BudgetGuard } from "../domain/budget-guard.ts";
import type { ToolPermissions } from "./tool-permissions.ts";

export interface SessionApprovalsDeps {
  flow: ApprovalFlow;
  budget: BudgetGuard;
  tools: () => ToolPermissions | undefined;
}

export class SessionApprovals {
  private readonly deps: SessionApprovalsDeps;

  constructor(deps: SessionApprovalsDeps) {
    this.deps = deps;
  }

  applyApprovedSteer(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.deps.flow.applyApprovedSteer(approvalId, decidedByLabel);
  }

  applyApproved(approvalId: string, decidedByLabel?: string): Promise<Ack> {
    return this.deps.flow.applyApproved(approvalId, decidedByLabel);
  }

  requestAgentAction(
    kind: AgentActionKind,
    sessionId: string | null,
    payload: Record<string, unknown>,
    actor: string,
  ): Promise<Ack & { approvalId?: string }> {
    return this.deps.flow.requestAgentAction(kind, sessionId, payload, actor);
  }

  requestToolPermission(
    sessionId: string,
    req: ToolPermissionRequest,
  ): Promise<{ ok: true; id: string } | { ok: false; detail: string }> {
    const tools = this.deps.tools();
    return tools
      ? tools.request(sessionId, req)
      : Promise.resolve({ ok: false, detail: "tool permissions not enabled" });
  }

  answerToolQuestion(id: string, answers: Record<string, string>): boolean {
    return this.deps.tools()?.answerQuestion(id, answers) ?? false;
  }

  pollToolPermission(sessionId: string, id: string): Promise<ToolPermissionPoll | undefined> {
    const tools = this.deps.tools();
    return tools ? tools.poll(sessionId, id) : Promise.resolve(undefined);
  }

  applyBudgetTopUp(sessionId: string, newBudgetUsd: number, actor?: string): Promise<Ack> {
    return this.deps.budget.applyBudgetTopUp(sessionId, newBudgetUsd, actor);
  }
}
