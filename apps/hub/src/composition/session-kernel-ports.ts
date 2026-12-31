/**
 * EPIC-P112 T112.128 — was der Sessions-Kern von außen bekommt, mit Vorgaben aufgelöst. Einmal beim
 * Aufbau gelesen, danach unveränderlich. Nur die Composition sieht dieses Objekt; ein Use Case bekommt
 * einzeln, was er braucht.
 */
import type { HubLogger } from "@ancientvoid/contracts";
import { SessionLaufzeit } from "../features/sessions/application/session-laufzeit.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";
import { systemClock } from "../features/sessions/application/system-clock.ts";
import { DEFAULT_HEARTBEAT_MS, DEFAULT_STEER_WAIT_MS } from "../features/sessions/domain/session-state.ts";

function defaultConsoleLogger(prefix = ""): HubLogger {
  const tag = prefix ? `${prefix} ` : "";
  return {
    debug: (msg, fields) => console.log(`${tag}${msg}`, fields ?? ""),
    info: (msg, fields) => console.log(`${tag}${msg}`, fields ?? ""),
    warn: (msg, fields) => console.warn(`${tag}${msg}`, fields ?? ""),
    error: (msg, fields) => console.error(`${tag}${msg}`, fields ?? ""),
    child: (_fields) => defaultConsoleLogger(prefix),
  };
}

export type SessionKernelPorts = ReturnType<typeof sessionKernelPorts>;

export function sessionKernelPorts(opts: SessionsOptions) {
  const { collaborators } = opts;
  const observability = opts.observability ?? {};
  return {
    state: new SessionLaufzeit(),
    store: opts.events,
    registry: opts.adapters,
    runner: opts.workers,
    repo: opts.repo,
    notifications: opts.notifications,
    queue: opts.queue,
    inputs: opts.sessionInputs(opts.db),
    turnMetricStore: collaborators.runs.turnMetrics(opts.db),
    collaborators,
    workspaces: collaborators.workspace.runtime,
    workspaceServices: collaborators.workspace.services,
    manifestApprovals: collaborators.workspace.manifestApprovals,
    checkoutLeases: collaborators.workspace.checkoutLeases,
    operationStore: collaborators.approvals.operations,
    worktrees: opts.workplace ?? undefined,
    approvals: opts.approvals ?? undefined,
    workspaceApprovals: opts.workspaceApprovals ?? undefined,
    toolGate: opts.toolPermissions ?? undefined,
    artifacts: opts.artifacts ?? undefined,
    pforte: opts.pforte ?? undefined,
    engineHold: opts.engineHold,
    access: opts.access ?? undefined,
    logger: observability.logger ?? defaultConsoleLogger(),
    metrics: observability.metrics,
    clock: opts.clock ?? systemClock,
    createId: opts.createId ?? (() => crypto.randomUUID()),
    redactEvent: opts.redactEvent ?? ((event) => event),
    automaticCompaction: observability.automaticCompaction ?? (() => false),
    mainSyncSettings: opts.mainSyncSettings ?? undefined,
    defaultPermissionMode: opts.defaultPermissionMode ?? null,
    dailyCapUsd: opts.dailyCapUsd ?? null,
    mirrorDataDir: opts.mirrorDataDir ?? collaborators.discovery.defaultOpencodeDataDir(),
    autoResumeInterrupted: observability.autoResumeInterrupted ?? true,
    recoveryBudgetMs: observability.recoveryBudgetMs ?? 3000,
    recoveryWaitMs: observability.recoveryWaitMs ?? 10_000,
    steerWaitMs: observability.steerWaitMs ?? DEFAULT_STEER_WAIT_MS,
    heartbeatIntervalMs: opts.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS,
  };
}
