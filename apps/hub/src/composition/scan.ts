// Bindung des Scan-Features (EPIC-P106 T106.29, ADR-0146 Regel 4): der Composition Root
// baut den Dienst aus den Feature-Dateien; die Fläche kennt nur ihre Ports.
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import type { HubConfig } from "./config.ts";
import type { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import type { ApprovalsApi, OperationsApi } from "../features/approvals/application/api.ts";
import { ScanService, type ScanServiceConfig } from "../features/scan/application/service.ts";

export interface ScanWiring {
  config: HubConfig;
  dataDir: string;
  approvals: ApprovalsApi | null | undefined;
  operations: OperationsApi;
  settings: SettingsStore;
  logger: { info(message: string): void; warn(message: string): void; error(message: string): void };
}

/** EPIC-P80 (ADR-0118): Pentest-Scan — der Hub ist Auftraggeber und Anzeiger,
 * Ausführungswerk bleibt beim Backend. Gebaut wird der Dienst nur mit Backend
 * (Routen erklären die Lage, K10). */
export async function wireScan(wiring: ScanWiring): Promise<ScanService | undefined> {
  const { config, dataDir, approvals, operations, settings, logger } = wiring;
  if (!config.pentest || (config.pentest.backends.length === 0 && !config.pentest.backendUrl)) return undefined;
  const scan = new ScanService(
    {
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
    {
      readFile: async (path: string) => readFile(path, "utf8").catch(() => null),
      appendFile: async (path: string, data: string) => {
        await appendFile(path, data, "utf8");
      },
      writeFile: async (path: string, data: string) => {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, data, "utf8");
      },
      now: () => new Date(),
      ...(approvals ? { approvals } : {}),
      operations,
      settings,
      logger: {
        info: (m: string) => logger.info(`scan: ${m}`),
        warn: (m: string) => logger.warn(`scan: ${m}`),
        error: (m: string) => logger.error(`scan: ${m}`),
      },
    },
    resolve(dataDir, "scan"),
  );
  await scan.load();
  logger.info(`scan: ${config.pentest.backends.length > 0 ? `${config.pentest.backends.length} Backends` : `Backend ${config.pentest.backendUrl}`} (${config.pentest.targets.length} Ziele gelistet)`);
  return scan;
}
