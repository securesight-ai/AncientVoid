import type { DeploymentIdentity, HarnessInventoryEntry } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { StatusClient } from "../application/ports.ts";

/** Feature-eigene Status-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.62). */
export function createStatusHttpClient({ api }: Http): StatusClient {
  return {
    health: () =>
      api<{ ok: boolean; serverTime: string; deployment?: DeploymentIdentity }>("/api/health"),
    inventory: () => api<{ items: HarnessInventoryEntry[] }>("/api/inventory"),
  };
}
