import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Evidence, FABRIC_SCHEMA_VERSION, type FabricCapability, type QualificationCostMetrics } from "@ancientvoid/contracts";
import type { FabricProjectRuntime } from "../../../../src/features/fabric/domain/project-runtime.ts";
import { reconcileFabricProject } from "../../../../src/features/fabric/domain/reconciler.ts";
import type { QualificationWorkspace} from "./qualification-fixture.ts";
import { contentDigest, isSyntheticGitSha } from "./qualification-fixture.ts";

export const INTEGRATION_CAPS: FabricCapability[] = [
  "task.read",
  "integration.merge",
  "policy.read",
  "verification.run",
];

/** T96.15: das Harness vertraut nur seinem eigenen Runner — am Gate deklariert, nicht per Präfix. */
export const QUAL_TRUSTED_RUNNERS = ["runner-qual-e2e"] as const;

export type ScenarioCtx = {
  seed: number;
  at: string;
  storeRoot: string;
  tick: number;
  nextAt: () => string;
  scenarioDir: (id: string) => string;
};

export function makeCtx(seed: number, at0: string, storeRoot: string): ScenarioCtx {
  let tick = 0;
  const baseMs = Date.parse(at0);
  mkdirSync(storeRoot, { recursive: true });
  return {
    seed,
    at: at0,
    storeRoot,
    get tick() {
      return tick;
    },
    nextAt() {
      tick += 1;
      return new Date(baseMs + tick * 1_000).toISOString();
    },
    scenarioDir(id: string) {
      const dir = join(storeRoot, "repos", id);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

export function budget(maxAgents: number) {
  return {
    maxActiveAgents: maxAgents,
    maxRepairAttempts: 4,
    maxReplans: 2,
    maxRuntimeMinutes: 240,
    completionReserveMinutes: 15,
  };
}

export function costs(input: {
  wallClockTicks: number;
  criticalPathTicks: number;
  budgetMinutesUsed: number;
  estimatedTokens: number;
  humanInterventions: number;
  maxWorkers: number;
  packageCount: number;
}): QualificationCostMetrics {
  return {
    schemaVersion: FABRIC_SCHEMA_VERSION,
    wallClockTicks: input.wallClockTicks,
    criticalPathTicks: input.criticalPathTicks,
    budgetMinutesUsed: input.budgetMinutesUsed,
    estimatedTokens: input.estimatedTokens,
    humanInterventions: input.humanInterventions,
    maxWorkers: input.maxWorkers,
    packageCount: input.packageCount,
  };
}

export function evidencePass(
  req: string,
  candidateSha: string,
  baseSha: string,
  at: string,
  idSuffix: string,
  payload: string,
) {
  return Evidence.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: `evidence-${idSuffix}`.slice(0, 64),
    requirement: req,
    oracle: "oracle-qual-e2e",
    oracleVersion: "1.0.0",
    result: "pass",
    inputDigest: contentDigest(`input:${payload}`),
    contractDigest: contentDigest(`contract:${payload}`),
    baseSha,
    candidateSha,
    toolchainDigest: contentDigest(`toolchain:node:${process.version}`),
    environmentDigest: contentDigest(`env:local-qual`),
    runnerId: "runner-qual-e2e",
    durationMs: 50,
    recordedAt: at,
  });
}

export function assertRealSha(sha: string, label: string): void {
  if (isSyntheticGitSha(sha)) throw new Error(`${label}: synthetische SHA verboten (${sha})`);
}

/**
 * Lease-Wellen: Ready-Tasks → echte Package-Implementierung + Build/Test + Commit.
 */
export function runWorkerWaves(
  runtime: FabricProjectRuntime,
  ctx: ScenarioCtx,
  maxWorkers: number,
  workspace: QualificationWorkspace,
  candidateByTask: Map<string, string>,
): { waves: number; leases: number } {
  let waves = 0;
  let leases = 0;
  for (let guard = 0; guard < 64; guard++) {
    const at = ctx.nextAt();
    reconcileFabricProject(runtime, at);
    if (runtime.isTerminal()) break;
    const ready = runtime.readyTaskIds().filter((id) => {
      const node = runtime.snapshot().tasks.find((t) => t.spec.id === id);
      return node && (node.status === "ready" || node.status === "pending" || node.status === "stale");
    });
    if (ready.length === 0) {
      const open = runtime.snapshot().tasks.some(
        (t) => t.status !== "succeeded" && t.status !== "cancelled" && t.status !== "failed",
      );
      if (!open) break;
      continue;
    }
    waves += 1;
    const batch = ready.slice(0, maxWorkers);
    for (const taskId of batch) {
      const leaseAt = ctx.nextAt();
      const acquired = runtime.acquireLease({
        taskId,
        holderId: `worker-${leases % maxWorkers}`,
        ttlMs: 60_000,
        at: leaseAt,
      });
      if (!acquired.ok) continue;
      leases += 1;
      const m = /^task-p(\d+)$/.exec(taskId);
      const pkgIndex = m ? Number(m[1]) : 1;
      const done = workspace.completePackage(pkgIndex, `qual ${taskId} implement`);
      candidateByTask.set(taskId, done.sha);
      const doneAt = ctx.nextAt();
      runtime.setTaskStatus(taskId, "succeeded", doneAt);
      const factoryId = runtime.snapshot().tasks.find((t) => t.spec.id === taskId)?.spec.factoryId;
      if (factoryId) {
        const peerOpen = runtime
          .snapshot()
          .tasks.some(
            (t) =>
              t.spec.factoryId === factoryId &&
              t.spec.id !== taskId &&
              t.status !== "succeeded" &&
              t.status !== "cancelled",
          );
        if (!peerOpen) runtime.setFactoryStatus(factoryId, "accepted", doneAt);
      }
    }
  }
  return { waves, leases };
}
