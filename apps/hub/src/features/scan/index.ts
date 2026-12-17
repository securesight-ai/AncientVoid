/**
 * EPIC-P112 T112.28 — öffentliche Tür von scan (D4).
 */
import type { ScanApprovals, ScanIo, ScanOperations } from "./application/ports.ts";
import { ScanService, type ScanServiceConfig, type ScanSettings } from "./application/service.ts";
import { createNodeScanIo } from "./infrastructure/node-io.ts";
import { registerScanRoutes } from "./presentation/scan.routes.ts";

export function defaultScanIo(): ScanIo {
  return createNodeScanIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface ScanFeatureDeps {
  config: ScanServiceConfig;
  dir: string;
  /** Datei-/Crypto-/HTTP-I/O — infrastructure liefert `createNodeScanIo()`. */
  io: ScanIo;
  approvals: ScanApprovals | null;
  operations: ScanOperations;
  settings: ScanSettings;
  logger: { info(m: string): void; warn(m: string): void; error(m: string): void };
}

/** D4: genau ein Parameter. */
export function createScanFeature(deps: ScanFeatureDeps): ScanService {
  return new ScanService(
    deps.config,
    {
      io: deps.io,
      ...(deps.approvals ? { approvals: deps.approvals } : {}),
      operations: deps.operations,
      settings: deps.settings,
      logger: deps.logger,
    },
    deps.dir,
  );
}

export type { ScanIo } from "./application/ports.ts";
export type { ScanServiceConfig } from "./application/service.ts";
export { ScanService } from "./application/service.ts";
export { registerScanRoutes };
