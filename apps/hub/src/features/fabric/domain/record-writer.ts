import type { FabricProjectRecord } from "./project-runtime.ts";

/** Persistenz-Näht (Store bleibt bis T106.54 in core/infrastructure). */
export interface FabricRecordWriter {
  put(record: FabricProjectRecord): void;
}
