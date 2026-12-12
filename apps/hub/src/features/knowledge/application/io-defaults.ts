/**
 * EPIC-P112 T112.43c: Defaults für KnowledgeIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit Direktimport laden die Tür.
 */
import type { KnowledgeIo } from "./ports.ts";

let defaults: KnowledgeIo | null = null;

export function setKnowledgeIoDefaults(next: KnowledgeIo): void {
  defaults = next;
}

export function knowledgeIo(): KnowledgeIo {
  if (!defaults) {
    throw new Error("knowledge io defaults unset — import features/knowledge/index.ts first");
  }
  return defaults;
}
