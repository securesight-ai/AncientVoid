import type { FabricOutboxEntry } from "@ancientvoid/contracts";
import type { FabricProjectRecord } from "./project-runtime.ts";
import type { FabricProjectRuntime } from "./project-runtime.ts";
import type { FabricRecordWriter } from "./record-writer.ts";

/**
 * EPIC-P96 T96.4 / Konzept §5.1: Reconciler-Tick ohne LLM.
 * recoverExpiredLeases → Ready-Queue → Outbox-Intents; keine Worker-Starts hier.
 */

export interface ReconcileResult {
  recoveredLeases: string[];
  promotedReady: string[];
  promotedFactories: string[];
  outboxPending: FabricOutboxEntry[];
  phase: FabricProjectRecord["phase"];
  /** True, wenn der Tick den Record verändert und persistiert hat. */
  persisted: boolean;
}

export interface ReconcileOptions {
  /** Lease-TTL für Dispatch-Intents (nur Metadaten im Outbox-Payload). */
  leaseTtlMs?: number;
  /** Wenn gesetzt: nach Mutation speichern. */
  store?: FabricRecordWriter;
}

/**
 * Ein deterministischer Tick. LLM nur außerhalb (Planner T96.5) — hier nie.
 */
export function reconcileFabricProject(
  runtime: FabricProjectRuntime,
  at: string,
  opts: ReconcileOptions = {},
): ReconcileResult {
  if (runtime.isTerminal()) {
    return {
      recoveredLeases: [],
      promotedReady: [],
      promotedFactories: [],
      outboxPending: runtime.pendingOutbox(),
      phase: runtime.phase(),
      persisted: false,
    };
  }

  // T96.11 Soft-Stop: kein Dispatch, keine Ready-Promotion — Pause ist sichtbar.
  if (runtime.isPaused()) {
    return {
      recoveredLeases: [],
      promotedReady: [],
      promotedFactories: [],
      outboxPending: runtime.pendingOutbox(),
      phase: runtime.phase(),
      persisted: false,
    };
  }

  let dirty = false;
  const recoveredLeases = runtime.recoverExpiredLeases(at);
  if (recoveredLeases.length > 0) {
    dirty = true;
    for (const leaseId of recoveredLeases) {
      const enq = runtime.enqueueOutbox({
        idempotencyKey: `lease.recover:${leaseId}`,
        kind: "lease.recover",
        payload: { leaseId },
        at,
      });
      if (enq.ok && enq.created) dirty = true;
    }
  }

  const promotedFactories: string[] = [];
  for (const factoryId of runtime.readyFactoryIds()) {
    const snap = runtime.snapshot();
    const node = snap.factories.find((f) => f.contract.id === factoryId);
    if (!node || node.status === "ready") continue;
    runtime.setFactoryStatus(factoryId, "ready", at);
    promotedFactories.push(factoryId);
    dirty = true;
  }

  const promotedReady: string[] = [];
  for (const taskId of runtime.readyTaskIds()) {
    const snap = runtime.snapshot();
    const node = snap.tasks.find((t) => t.spec.id === taskId);
    if (!node) continue;
    if (node.status === "pending" || node.status === "stale") {
      runtime.setTaskStatus(taskId, "ready", at);
      promotedReady.push(taskId);
      dirty = true;
    }
    // Fencing im Key: nach Lease-Recovery (neues Token) erneut dispatchbar, sonst idempotent.
    const fencing = node.lastFencingToken ?? 0;
    const enq = runtime.enqueueOutbox({
      idempotencyKey: `task.dispatch:${taskId}:r${snap.planRevision}:f${fencing}`,
      kind: "task.dispatch",
      payload: {
        taskId,
        planRevision: snap.planRevision,
        leaseTtlMs: opts.leaseTtlMs ?? 900_000,
        fencingToken: fencing,
      },
      at,
    });
    if (enq.ok && enq.created) dirty = true;
  }

  // Phase: admitted/planning → executing sobald Ready-Arbeit existiert
  const phase = runtime.phase();
  if (
    (phase === "admitted" || phase === "planning") &&
    (promotedReady.length > 0 || runtime.readyTaskIds().length > 0)
  ) {
    runtime.setPhase("executing", at);
    dirty = true;
  }

  let persisted = false;
  if (dirty && opts.store) {
    opts.store.put(runtime.snapshot());
    persisted = true;
  }

  return {
    recoveredLeases,
    promotedReady,
    promotedFactories,
    outboxPending: runtime.pendingOutbox(),
    phase: runtime.phase(),
    persisted,
  };
}
