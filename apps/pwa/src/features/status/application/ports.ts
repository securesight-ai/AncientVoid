import type { DeploymentIdentity, EndpointEntryView, HarnessInventoryEntry, InferenceSourceList } from "@ancientvoid/contracts";
import type { StatusHarnessFeatures } from "../domain/harness-features.ts";
import type { CatalogAnswer } from "./provider-facts.ts";

/** Minimaler Adapter-Steckbrief für die Status-Seite (kein shared/api). */
export interface StatusAdapterInfo {
  id: string;
  /** Programm hinter dieser Registrierung; fehlt bei älteren Hubs. */
  harness?: string;
  version: string;
  capabilities: {
    reasoning: boolean;
    cost: boolean;
    features: StatusHarnessFeatures;
  };
}

export interface StatusAdapterUsage {
  adapterId: string;
  supported: boolean;
  quota: {
    windows: { id: string; utilization: number; resetsAt: string }[];
    overageAvailable?: boolean;
    overageBlockedReason?: string | null;
  } | null;
  observedAt: string | null;
}

export interface StatusClient {
  health: () => Promise<{ deployment?: DeploymentIdentity }>;
  inventory: () => Promise<{ items: HarnessInventoryEntry[] }>;
  catalog: (adapterId: string) => Promise<CatalogAnswer>;
  endpoints: () => Promise<EndpointEntryView[]>;
  probeEndpoint: (id: string) => Promise<EndpointEntryView>;
  engines: () => Promise<InferenceSourceList>;
}
