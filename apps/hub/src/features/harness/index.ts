/**
 * EPIC-P112 T112.15 — öffentliche Tür von harness (D4).
 */
import type { ProbeRunner } from "./application/inventory.ts";
import { createAccountQuota, type AccountQuotaReader, type AccountSource } from "./application/account-quota.ts";
import { accountFetch } from "./infrastructure/account-fetch.ts";
import { spawnProbeRunner } from "./infrastructure/probe-runner.ts";

export type { ProbeRunner } from "./application/inventory.ts";
export type { AccountQuotaReader } from "./application/account-quota.ts";

export function createAccountQuotaReader(sources: readonly AccountSource[]): AccountQuotaReader {
  return createAccountQuota(sources, accountFetch);
}

export interface HarnessDeps {
  probeRunner: ProbeRunner;
}

export interface HarnessFeature {
  probeRunner: ProbeRunner;
}

export function createHarnessFeature(deps: HarnessDeps): HarnessFeature {
  return { probeRunner: deps.probeRunner };
}

export function defaultHarnessDeps(): HarnessDeps {
  return { probeRunner: spawnProbeRunner() };
}
