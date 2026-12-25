import {
  accessInventoryPath,
  accessPath,
  accessProposalRejectPath,
  accessProposalsPath,
  accessScanPath,
  type AccessInventory,
  type AccessProposalRecord,
  type AccessState,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { AccessClient, AccessNotice } from "../application/ports.ts";

/** Feature-eigene Access-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.74). */
export function createAccessHttpClient({ api, apiResponse, stamped }: Http): AccessClient {
  return {
    accessState: () => stamped<AccessState>(accessPath),
    accessInventory: () => stamped<AccessInventory>(accessInventoryPath),
    accessScan: () => api<AccessInventory>(accessScanPath, { method: "POST", body: "{}" }),
    accessProposals: () => stamped<AccessProposalRecord[]>(accessProposalsPath),
    rejectProposal: (id) => api<AccessProposalRecord>(accessProposalRejectPath(id), { method: "POST", body: "{}" }),
    notifications: async (after = 0) => {
      const res = await apiResponse(`/api/notifications?after=${after}&limit=200`);
      return {
        ...((await res.json()) as { items: AccessNotice[]; lastId: number }),
        cachedAt: res.headers.get("X-AncientVoid-Cached-At"),
      };
    },
  };
}
