/**
 * Composition: Issue-Bridge, Metrik-Sampler, Token-Tempo und Pentest-Scan samt Start/Stopp
 * (aus legacy.ts gelöst, EPIC-P106 T106.67). Hängt am Hub-Boot über `startup`/`shutdown`.
 */
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { SessionsApi } from "../features/sessions/application/api.ts";
import { ExternalJobsService } from "../features/automations/index.ts";
import { externalJobsClock } from "./automations.ts";
import type { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import type { HubDatabase } from "./db.ts";
import type { HubConfig } from "./config.ts";
import type { wireApprovals } from "./approvals.ts";
import { wireIssues } from "./issues.ts";
import { wireNetzSammler } from "./netz.ts";
import { wireHostMetricsService } from "./hostmetrics.ts";
import { wireAiMetricsSampler } from "./aimetrics.ts";
import { wireInferenceTracker } from "./inference.ts";
import { wireScan } from "./scan.ts";
import type { Startable, Stoppable } from "./lifecycle.ts";
import type { createJsonLogger } from "../shared/logging/index.ts";

type Approvals = ReturnType<typeof wireApprovals>;

export interface IntegrationsInput {
  config: HubConfig;
  dataDir: string;
  sessions: SessionsApi;
  approvals: Approvals["approvals"];
  operations: Approvals["operations"];
  settings: SettingsStore;
  db: HubDatabase;
  logger: ReturnType<typeof createJsonLogger>;
}

export async function wireIntegrations(input: IntegrationsInput) {
  const { config, dataDir, sessions, approvals, operations, settings, db, logger } = input;
  // EPIC-P73 (ADR-0094): Issue-Session-Bridge — outbound, Label als Freigabe-Gate.
  const { client: issueClient, bridge: issueBridge, ghTokenFile } = await wireIssues({
    issues: config.issues,
    forge: config.forge,
    projectRoots: config.projectRoots,
    dataDir,
    sessions,
    logWarn: (line) => logger.warn(line),
    logInfo: (line) => logger.info(line),
  });
  const externalJobs = new ExternalJobsService({
    ...(issueClient ? { actions: issueClient } : {}),
    ...(issueBridge ? { bridge: issueBridge } : {}),
    clock: externalJobsClock,
  });
  // EPIC-P59 (ADR-0078): Metrik-Sampler — nur konfigurierte Quellen plus die dem Hub bekannten
  // Modell-Server; Secrets nur als Dateireferenz (ADR-0011).
  const keyFile = (file: string | undefined) => (file ? resolve(file.replace(/^~(?=\/)/, homedir())) : undefined);
  // EPIC-P81 (ADR-0117): Host-Metriken — eigener Host plus Hosts ohne Hub.
  const hostMetrics = wireHostMetricsService(config, { dataDir, keyFile, logger });
  const aimetrics = wireAiMetricsSampler(config, { keyFile, logger });
  // EPIC-P110 T110.3/T110.4 (ADR-0173): die Abzüge der Hosts fürs Netz-Cockpit — eigener Host plus Hosts ohne
  // Hub — und Restic aus festen Kommandos.
  const netzSammler = wireNetzSammler(config, { db, keyFile, logger });
  // EPIC-P79 (ADR-0125): Token-Tempo-Tracker.
  const inference = wireInferenceTracker(config, { dataDir, logger });
  // EPIC-P80 (ADR-0118): Pentest-Scan.
  const scan = await wireScan({ config, dataDir, approvals, operations, settings, logger });
  const startup: Startable[] = [
    { name: "issueBridge", start: () => { issueBridge?.start(); } },
    { name: "aimetrics", start: () => { aimetrics?.start(); } },
    { name: "hostMetrics", start: () => { hostMetrics?.start(); } },
    { name: "netzSammler", start: () => { netzSammler?.abzug.start(); netzSammler?.restic?.start(); } },
    { name: "scan", start: () => { scan?.start(); } },
  ];
  // Registrierungsfolge; stopAll läuft rückwärts (issueBridge zuerst, scan zuletzt).
  const shutdown: Stoppable[] = [
    { name: "scan", stop: () => { scan?.stop(); } },
    { name: "inference", stop: () => { inference?.stop(); } },
    { name: "hostMetrics", stop: () => { hostMetrics?.stop(); } },
    { name: "netzSammler", stop: () => { netzSammler?.restic?.stop(); netzSammler?.abzug.stop(); } },
    { name: "aimetrics", stop: () => { aimetrics?.stop(); } },
    { name: "issueBridge", stop: () => { issueBridge?.stop(); } },
  ];
  return { externalJobs, ghTokenFile, hostMetrics, netzSammler, aimetrics, inference, scan, startup, shutdown };
}
