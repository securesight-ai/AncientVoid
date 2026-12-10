import type { FabricProjectRecord } from "./project-runtime.ts";

/** Persistenz-Näht (schmaler als FabricStore — nur put für Planner/Reconciler). */
export interface FabricRecordWriter {
  put(record: FabricProjectRecord): void;
}
