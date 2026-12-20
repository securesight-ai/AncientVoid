import { FabricAdmission } from "../domain/admission.ts";
import type { FabricMergeQueue } from "../domain/merge-queue.ts";
import type { FabricControlStore } from "./ports.ts";

/**
 * EPIC-P96 T96.16 / K7: Broker und Merge-Queue eines Projekts an den Steuer-Store binden.
 * Nach einem Hub-Neustart stellt `restoreAdmission` Grants und Budget-Reservierungen wieder her
 * (kein Doppel-Ausgeben, Widerrufe bleiben); `bindControl` schreibt jede Änderung, bevor der Aufrufer handelt.
 */
export function restoreAdmission(control: FabricControlStore, projectId: string): FabricAdmission | null {
  const saved = control.load(projectId).admission;
  return saved ? FabricAdmission.restore(saved) : null;
}

export function restoreMergeQueue(control: FabricControlStore, projectId: string, queue: FabricMergeQueue): void {
  queue.replace(control.load(projectId).mergeQueue);
}

export function bindControl(
  input: { control: FabricControlStore; projectId: string; now: () => string },
  parts: { admission?: FabricAdmission; queue?: FabricMergeQueue },
): void {
  const { control, projectId, now } = input;
  parts.admission?.setPersist((admission) => control.update(projectId, { admission }, now()));
  parts.queue?.setPersist((mergeQueue) => control.update(projectId, { mergeQueue }, now()));
}
