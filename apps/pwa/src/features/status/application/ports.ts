import type { AccountQuotaEntry, DeploymentIdentity, EndpointEntryView, HarnessInventoryEntry, HarnessProgramEntry, HostMetricsHistory, HostMetricsReport, InferenceSourceList } from "@ancientvoid/contracts";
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
  /** `programs`: das Programm jeder Registrierung (T128.7); fehlt bei älteren Hubs. */
  inventory: () => Promise<{ items: HarnessInventoryEntry[]; programs?: HarnessProgramEntry[] }>;
  catalog: (adapterId: string) => Promise<CatalogAnswer>;
  endpoints: () => Promise<EndpointEntryView[]>;
  probeEndpoint: (id: string) => Promise<EndpointEntryView>;
  engines: () => Promise<InferenceSourceList>;
  /** EPIC-P95 T95.2/T95.4: Anbieterkonten, die der Hub abfragt. */
  accounts: () => Promise<AccountQuotaEntry[]>;
  /** EPIC-P95 T95.5: gemessene Rechner und ihr Stromverlauf (P81). */
  hosts: () => Promise<HostMetricsReport>;
  powerHistory: (hostId: string, range: "24h" | "7d") => Promise<HostMetricsHistory>;
}
