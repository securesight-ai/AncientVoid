import type { DeploymentIdentity, HarnessInventoryEntry } from "@ancientvoid/contracts";
import type { StatusHarnessFeatures } from "../domain/harness-features.ts";

/** Minimaler Adapter-Steckbrief für die Status-Seite (kein shared/api). */
export interface StatusAdapterInfo {
  id: string;
  version: string;
  capabilities: {
    reasoning: boolean;
    cost: boolean;
    features: StatusHarnessFeatures;
  };
}

export interface StatusUsageWindow {
  id: string;
  utilization: number;
  resetsAt: string;
}

export interface StatusAdapterUsage {
  adapterId: string;
  supported: boolean;
  quota: {
    windows: StatusUsageWindow[];
    overageAvailable?: boolean;
    overageBlockedReason?: string | null;
  } | null;
  observedAt: string | null;
}

export interface StatusClient {
  health: () => Promise<{ deployment?: DeploymentIdentity }>;
  inventory: () => Promise<{ items: HarnessInventoryEntry[] }>;
}
