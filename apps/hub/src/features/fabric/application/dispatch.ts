import type { FactoryContract, TaskSpec } from "@ancientvoid/contracts";
import type { FabricAdmission } from "../domain/admission.ts";
import { FabricProjectRuntime } from "../domain/project-runtime.ts";
import type { FabricControlStore, FabricLog, FabricStore } from "./ports.ts";

/**
 * EPIC-P96 T96.14 S5 / Konzept §3.7–3.8: Outbox `task.dispatch` → Lease → Child-Grant → Dispatcher.
 *
 * Reihenfolge je Task (append-before-effect): Lease + Grant + Budget stehen im Journal, **bevor** der Dispatcher startet;
 * die gestartete Session steht unter dem Outbox-Schlüssel im Steuerjournal, bevor der Eintrag als gesendet gilt.
 * Ein Absturz dazwischen heilt der nächste Durchgang über diesen Schlüssel — es startet nie zwei Läufe für denselben Versuch.
 */

export interface FabricDispatchRequest {
  projectId: string;
  repo: string;
  targetRef: string;
  task: TaskSpec;
  factory: FactoryContract;
  grantId: string;
  leaseId: string;
  fencingToken: number;
  attempt: number;
  /** Outbox-Schlüssel — stabil über Neustarts, Dedupe-Schlüssel des Dispatchers. */
  claimKey: string;
}

export type FabricDispatchStart =
  | { ok: true; sessionId: string }
  | { ok: false; retry: boolean; code: string; reason: string };

/** Hafen zur Ausführung (Composition bindet ihn an den Dark-Lauf). Wirft nie. */
export interface FabricDispatcher {
  /** Läuft im Repo gerade etwas, das keinen zweiten Lauf zulässt (Dark: ein offener Lauf je Projekt)? */
  busy(repo: string): boolean;
  start(request: FabricDispatchRequest): Promise<FabricDispatchStart>;
}

export interface FabricDispatchDeps {
  store: FabricStore;
  control: FabricControlStore;
  dispatcher: FabricDispatcher;
  admissionOf(projectId: string): FabricAdmission | null;
  enabled(): boolean;
  log: FabricLog | null;
}

const BUILDER_CAPS = ["task.read", "task.execute", "workspace.write", "evidence.produce"] as const;

const grantIdFor = (taskId: string, fencing: number): string => `grant-${taskId}-f${fencing}`.slice(0, 64).replace(/-+$/g, "");

export interface DispatchSummary {
  started: number;
  waiting: number;
  refused: number;
}

/** Ein Durchgang für ein Projekt. Wirft nie; Fehler stehen im Log und in den Messereignissen. */
export async function dispatchProject(deps: FabricDispatchDeps, projectId: string, at: string): Promise<DispatchSummary> {
  const summary: DispatchSummary = { started: 0, waiting: 0, refused: 0 };
  if (!deps.enabled()) return summary;
  const first = deps.store.load(projectId);
  if (!first) return summary;
  const pending = first.outbox.filter((e) => e.kind === "task.dispatch" && e.dispatchedAt === null && e.completedAt === null);

  for (const entry of pending) {
    const record = deps.store.load(projectId);
    if (!record || record.cancelledAt || record.pausedAt !== null) break;
    const runtime = new FabricProjectRuntime(record);
    if (runtime.isTerminal()) break;
    const taskId = String(entry.payload.taskId ?? "");
    const claimKey = entry.idempotencyKey;
    const node = record.tasks.find((t) => t.spec.id === taskId);
    if (!node) continue;

    // Heilung: Start liegt schon im Journal, nur der Vermerk fehlt.
    const known = deps.control.load(projectId).dispatches[claimKey];
    if (known) {
      runtime.markOutboxDispatched(entry.id, at);
      deps.store.put(runtime.snapshot());
      continue;
    }
    if (node.status !== "ready") continue;

    const active = record.leases.filter((l) => l.revokedAt === null && Date.parse(l.expiresAt) > Date.parse(at)).length;
    if (active >= record.project.budget.maxActiveAgents || deps.dispatcher.busy(record.project.target.repo)) {
      summary.waiting += 1;
      break;
    }
    const factory = record.factories.find((f) => f.contract.id === node.spec.factoryId)?.contract;
    const admission = deps.admissionOf(projectId);
    if (!factory || !admission) {
      deps.log?.error("fabric.dispatch: Factory oder Broker fehlt", { projectId, taskId });
      summary.refused += 1;
      continue;
    }

    const ttlMs = Math.max(1, factory.budget.maxRuntimeMinutes) * 60_000;
    const leased = runtime.acquireLease({ taskId, holderId: `fabric:${claimKey}`.slice(0, 120), ttlMs, at });
    if (!leased.ok) {
      summary.waiting += 1;
      continue;
    }
    const attempt = runtime.snapshot().leases.filter((l) => l.taskId === taskId).length;
    const grantId = grantIdFor(taskId, leased.lease.fencingToken);
    const admitted = admission.admitChild({
      root: admission.rootGrant(),
      contract: factory,
      role: "builder",
      grantId,
      issuedAt: at,
      fabricEnabled: deps.enabled(),
      projectAllowed: true,
      requestedCapabilities: [...BUILDER_CAPS],
      taskId,
    });
    if (!admitted.ok) {
      runtime.revokeLease(leased.lease.id, at, "ready");
      deps.store.put(runtime.snapshot());
      deps.control.appendMetric(projectId, { type: "task.dispatch_failed", at, taskId, attempt, code: "admission_refused" });
      deps.log?.warn("fabric.dispatch: Admission verweigert", { projectId, taskId, reason: admitted.reason });
      summary.refused += 1;
      break;
    }
    deps.store.put(runtime.snapshot());

    let started: FabricDispatchStart;
    try {
      started = await deps.dispatcher.start({
        projectId,
        repo: record.project.target.repo,
        targetRef: record.project.target.targetRef,
        task: node.spec,
        factory,
        grantId,
        leaseId: leased.lease.id,
        fencingToken: leased.lease.fencingToken,
        attempt,
        claimKey,
      });
    } catch (err) {
      started = { ok: false, retry: true, code: "dispatcher_threw", reason: err instanceof Error ? err.message.slice(0, 200) : "Fehler" };
    }

    const after = deps.store.load(projectId);
    const rt = new FabricProjectRuntime(after ?? record);
    if (!started.ok) {
      admission.revoke(grantId, at);
      rt.revokeLease(leased.lease.id, at, "ready");
      deps.store.put(rt.snapshot());
      deps.control.appendMetric(projectId, { type: "task.dispatch_failed", at, taskId, attempt, code: started.code });
      deps.log?.warn("fabric.dispatch: Start gescheitert", { projectId, taskId, code: started.code, retry: started.retry });
      summary.refused += 1;
      break;
    }
    // Erst das Steuerjournal, dann der Vermerk im Record.
    deps.control.update(projectId, { dispatches: { ...deps.control.load(projectId).dispatches, [claimKey]: { sessionId: started.sessionId, at } } }, at);
    rt.markOutboxDispatched(entry.id, at);
    rt.setTaskStatus(taskId, "running", at);
    deps.store.put(rt.snapshot());
    deps.control.appendMetric(projectId, { type: "task.dispatched", at, taskId, attempt, sessionId: started.sessionId, grantId, fencingToken: leased.lease.fencingToken });
    summary.started += 1;
  }
  return summary;
}

