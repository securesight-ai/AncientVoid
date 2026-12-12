/**
 * EPIC-P112 T112.33: Defaults für AttachmentsIo, gesetzt von der Feature-Tür (index.ts).
 * application/presentation importieren kein node:*; Tests laden die Tür.
 */
import type { AttachmentsIo } from "./ports.ts";

let defaults: AttachmentsIo | null = null;

export function setAttachmentsIoDefaults(next: AttachmentsIo): void {
  defaults = next;
}

export function attachmentsIo(): AttachmentsIo {
  if (!defaults) {
    throw new Error("attachments io defaults unset — import features/attachments/index.ts first");
  }
  return defaults;
}
