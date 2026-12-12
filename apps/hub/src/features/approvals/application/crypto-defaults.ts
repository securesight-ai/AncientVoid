/**
 * EPIC-P112 T112.18: Defaults für Ids/Hasher, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:crypto; Tests mit `new ApprovalService(db)` laden die Tür.
 */
import type { Hasher } from "./hasher.ts";
import type { Ids } from "./ids.ts";

let defaults: { ids: Ids; hasher: Hasher } | null = null;

export function setApprovalsCryptoDefaults(next: { ids: Ids; hasher: Hasher }): void {
  defaults = next;
}

export function approvalsCryptoDefaults(): { ids: Ids; hasher: Hasher } {
  if (!defaults) {
    throw new Error("approvals crypto defaults unset — import features/approvals/index.ts first");
  }
  return defaults;
}
