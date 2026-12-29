import { COMPONENT_POWER_KEY, type AccountQuotaEntry, type DeploymentIdentity, type EndpointEntryView, type HarnessInventoryEntry, type HarnessProgramEntry, type HostMetricsHistory, type HostMetricsReport, type InferenceSourceList } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { StatusClient } from "../application/ports.ts";
import type { CatalogAnswer } from "../application/provider-facts.ts";

/** Feature-eigene Status-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.62). */
export function createStatusHttpClient({ api }: Http): StatusClient {
  return {
    health: () =>
      api<{ ok: boolean; serverTime: string; deployment?: DeploymentIdentity }>("/api/health"),
    inventory: () => api<{ items: HarnessInventoryEntry[]; programs?: HarnessProgramEntry[] }>("/api/inventory"),
    catalog: (adapterId) => api<CatalogAnswer>(`/api/adapters/${encodeURIComponent(adapterId)}/models`),
    endpoints: async () => (await api<{ endpoints: EndpointEntryView[] }>("/api/connections")).endpoints,
    probeEndpoint: async (id) =>
      (await api<{ endpoint: EndpointEntryView }>(`/api/connections/endpoints/${encodeURIComponent(id)}/probe`, { method: "POST", body: "{}" })).endpoint,
    engines: () => api<InferenceSourceList>("/api/inference/sources"),
    accounts: async () => (await api<{ accounts: AccountQuotaEntry[] }>("/api/quota-accounts")).accounts,
    hosts: () => api<HostMetricsReport>("/api/hostmetrics"),
    powerHistory: (hostId, range) =>
      api<HostMetricsHistory>(`/api/hostmetrics/history?id=${encodeURIComponent(hostId)}&range=${range}&key=${COMPONENT_POWER_KEY}`),
  };
}
