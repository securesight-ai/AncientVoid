import type { FabricProjectSummary, FabricProjectView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { FabricClient } from "../application/ports.ts";

/** Feature-eigene Fabric-HTTP-Methoden (T112.68). */
export function createFabricHttpClient({ api }: Http): FabricClient {
  return {
    fabricList: async () => (await api<{ projects: FabricProjectSummary[] }>("/api/fabric/projects")).projects,
    fabricGet: (id) => api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}`),
    fabricStop: (id) =>
      api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}/stop`, {
        method: "POST",
        body: "{}",
      }),
    fabricResume: (id) =>
      api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}/resume`, {
        method: "POST",
        body: "{}",
      }),
    fabricCancel: (id) =>
      api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        body: "{}",
      }),
  };
}
