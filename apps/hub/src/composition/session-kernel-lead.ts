/** EPIC-P117 T117.14 (ADR-0155 §4) / EPIC-P112 T112.128 — Übergabe, Führungswechsel und sein Ausgleich. */
import { INTERNAL_LEAD_MOVE, unboundLeadMove } from "../features/sessions/application/handover-lead.ts";
import { LeadMove } from "../features/sessions/application/handover-move.ts";
import { SessionHandover } from "../features/sessions/application/handover-session.ts";
import { LeadRecover } from "../features/sessions/application/lead-recover.ts";
import type { SessionRuntimeHost } from "../features/sessions/application/session-runtime.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import type { SessionKernelCalls } from "./session-kernel-calls.ts";
import type { SessionKernelControl } from "./session-kernel-control.ts";
import type { SessionKernelPorts } from "./session-kernel-ports.ts";

export function wireSessionLead(k: SessionKernelPorts, calls: SessionKernelCalls, host: SessionRuntimeHost, control: SessionKernelControl, opts: SessionsOptions) {
  const { store } = k;
  const { live } = k.state;
  const { list, get, create, stop, archive, emitSystem } = calls;
  const queued = (sessionId: string) => k.queue.count(sessionId);
  const chainWork = <T>(sessionId: string, work: () => Promise<T>) => host.queueFlow.chainWork(sessionId, work);
  const journal = async (sessionId: string, kind: string, payload: Record<string, unknown>) => {
    const session = live.get(sessionId) ?? calls.openStopped(sessionId);
    if (session) return emitSystem(session, kind, payload);
    const record = get(sessionId);
    if (!record) throw new Error("unknown session");
    await calls.appendCold(record, kind, payload);
  };

  const steps = opts.observability?.leadMoveSteps;
  const leadMoveUC: LeadMove = new LeadMove({
    live, store, list, get, queued, journal, create, stop, archive, chainWork,
    emitPrompt: calls.emitPrompt,
    launchAdapter: (session, spec, options) => host.launchAdapter(session, spec, options),
    steerNow: (sessionId, input, actor, meta) => host.steerUC.steerNow(sessionId, input, actor, meta),
    claimDirectCheckout: (session) => host.claimDirectCheckout(session),
    gateWorkspace: (session, baseSha, spec, actor) => host.gateWorkspace(session, baseSha, spec, actor),
    settle: (sessionId) => leadRecoverUC.settle(sessionId),
    ...(steps ? { steps } : {}),
  });
  const leadRecoverUC: LeadRecover = new LeadRecover({ live, store, list, get, journal, archive, inProgress: (sessionId) => leadMoveUC.isMoving(sessionId) });

  const handoverUC = new SessionHandover({
    live, store, list, stop, create, queued, chainWork,
    secretHold: calls.secretHold,
    sessionOrigin: calls.sessionOrigin,
    emitEvents: calls.emitEvents,
    parkFor: calls.parkFor,
    checkpoint: (id) => control.plans.checkpoint(id, { reason: "handover" }),
    leadMove: opts.leadMove === INTERNAL_LEAD_MOVE
      ? { moveLead: (id, request, actor) => leadMoveUC.moveLead(id, request, actor), reclaim: (id) => leadMoveUC.reclaim(id), isMoving: (id) => leadMoveUC.isMoving(id) }
      : (opts.leadMove ?? unboundLeadMove),
  });

  return { handoverUC, leadMoveUC, leadRecoverUC };
}
