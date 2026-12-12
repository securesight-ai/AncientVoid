/**
 * EPIC-P112 T112.21: Defaults für WorkspaceIo, gesetzt von der Feature-Tür (index.ts).
 * application importiert kein node:*; Tests mit `new MainSyncEngine()` laden die Tür.
 */
import type { WorkspaceIo } from "./ports.ts";

let defaults: WorkspaceIo | null = null;

export function setWorkspaceIoDefaults(next: WorkspaceIo): void {
  defaults = next;
}

export function workspaceIo(): WorkspaceIo {
  if (!defaults) {
    throw new Error("workspace io defaults unset — import features/workspace/index.ts first");
  }
  return defaults;
}
