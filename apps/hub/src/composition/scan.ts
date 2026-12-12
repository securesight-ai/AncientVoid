/**
 * EPIC-P112 T112.28 — Composition verdrahtet die scan-Tür (D4).
 * EPIC-P80 (ADR-0118): Pentest-Scan — der Hub ist Auftraggeber und Anzeiger,
 * Ausführungswerk bleibt beim Backend. Gebaut wird der Dienst nur mit Backend
 * (Routen erklären die Lage, K10). I/O hinter ScanIo.
 */
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { HubConfig } from "./config.ts";
import type { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import type { ApprovalsApi, OperationsApi } from "../features/approvals/application/api.ts";
import {
  createScanFeature,
  defaultScanIo,
  type ScanIo,
  type ScanService,
  type ScanServiceConfig,
} from "../features/scan/index.ts";

export interface ScanWiring {
  config: HubConfig;
  dataDir: string;
  approvals: ApprovalsApi | null | undefined;
  operations: OperationsApi;
  settings: SettingsStore;
  logger: { info(message: string): void; warn(message: string): void; error(message: string): void };
  /** Tests können den Port überschreiben; Production: defaultScanIo(). */
  io?: ScanIo;
}

export async function wireScan(wiring: ScanWiring): Promise<ScanService | undefined> {
  const { config, dataDir, approvals, operations, settings, logger } = wiring;
  if (!config.pentest || (config.pentest.backends.length === 0 && !config.pentest.backendUrl)) return undefined;
  const io = wiring.io ?? defaultScanIo();
  const scan = createScanFeature({
    config: {
      backendUrl: config.pentest.backendUrl ?? null,
      credentialsFile: config.pentest.credentialsFile ? resolve(config.pentest.credentialsFile.replace(/^~(?=\/)/, homedir())) : null,
      enabled: config.pentest.enabled,
      probeIntervalMs: config.pentest.probeIntervalMs,
      timeoutMs: config.pentest.jobTimeoutMs,
      windowHours: config.pentest.windowHours,
      targets: config.pentest.targets,
      tools: config.pentest.tools,
      // EPIC-P93: die Weiche — die Dateireferenzen werden hier aufgelöst (ADR-0011).
      backends: config.pentest.backends.map((b) => ({ ...b, ...(b.credentialsFile ? { credentialsFile: resolve(b.credentialsFile.replace(/^~(?=\/)/, homedir())) } : {}) })),
    } satisfies ScanServiceConfig,
    dir: resolve(dataDir, "scan"),
    io,
    approvals: approvals ?? null,
    operations,
    settings,
    logger: {
      info: (m: string) => logger.info(`scan: ${m}`),
      warn: (m: string) => logger.warn(`scan: ${m}`),
      error: (m: string) => logger.error(`scan: ${m}`),
    },
  });
  await scan.load();
  logger.info(`scan: ${config.pentest.backends.length > 0 ? `${config.pentest.backends.length} Backends` : `Backend ${config.pentest.backendUrl}`} (${config.pentest.targets.length} Ziele gelistet)`);
  return scan;
}
