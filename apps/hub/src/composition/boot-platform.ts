/**
 * Composition: Plattform — Datenbank, Speicher, Identität, Worker, Registry, Einstellungen, Gatekeeper (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { wireAssistantModel, wireGatekeeper } from "./gatekeeper.ts";
import { wireAccessFile, wireAccessProposals } from "./access.ts";
import { hostname } from "node:os";
import { toHostId } from "@ancientvoid/contracts";
import { resolve } from "node:path";
import { wireDiscovery } from "./discovery.ts";
import { wireVault } from "./vault.ts";
import { wirePush } from "./push.ts";
import { wireApprovals } from "./approvals.ts";
import { wireIdentity } from "./identity.ts";
import type { bootRuntime } from "./runtime.ts";
import { loadReportingSinks } from "./config-load.ts";
import { HubDatabase } from "./db.ts";
import { EventStore } from "../features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import { wireFabricService } from "./fabric.ts";
import { MainSyncSettingsService, WorktreeManager, defaultWorkspaceIo } from "./workspace.ts";
import { wireAdapterRegistry, wireWorkerRunner } from "./workers.ts";
import { wireInferencePforte } from "./inference.ts";
import { wireAttachments } from "./attachments.ts";
import { defaultVoiceIo, sttModuleConfig } from "../features/voice/index.ts";

export type Runtime = Awaited<ReturnType<typeof bootRuntime>>;
export type Platform = Awaited<ReturnType<typeof bootPlatform>>;

export async function bootPlatform(rt: Runtime) {
  const { configPath, config, dataDir, logger, metrics } = rt;
  const sttConfig = sttModuleConfig(config.stt, defaultVoiceIo());
  const discovery = wireDiscovery(config);

  // EPIC-P97 (ADR-0137): read before anything is written, so recovery already redacts stored values.
  // T97.10: if the access broker is installed, it is where accesses live now.
  const { file: accessFile, access } = await wireAccessFile({ secretsFile: config.secretsFile, broker: config.broker, logWarn: (line) => logger.warn(line) });

  const db = new HubDatabase(resolve(dataDir, "hub.db"));
  // EPIC-P124 T124.4: Vorschläge für einen Zugang überstehen einen Neustart (K7); der Vermittler meldet, wann einer angelegt ist.
  const accessProposals = wireAccessProposals({ db, broker: access, socket: config.broker.socket, logWarn: (line) => logger.warn(line) });
  access.onRules((rules) => void accessProposals.reconcile(rules));
  // BUG-0397: the store only reports a flush that did not reach the disk — log line and counter live here.
  const store = new EventStore(dataDir, {
    onFlushError: (sessionId, err) => {
      metrics.inc("events_flush_failed");
      logger.error("event store flush failed", { sessionId, err: err instanceof Error ? err.message : String(err) });
    },
  });
  // EPIC-P106 T106.42: Token und WebAuthn sind ein Feature-Paar auf derselben Datenbank.
  const identity = wireIdentity(db);

  const runner = await wireWorkerRunner({ config, dataDir, logger });
  const registry = await wireAdapterRegistry({ config, configPath, logger });
  // EPIC-P96 T96.11: Fabric-Projektzustand (Observability CLI/UI).
  const fabric = wireFabricService({ dataDir });
  // T2.1: real per-session git worktree isolation (EPIC-P2). Projects that
  // aren't a git repo fall back to running in-place — see
  // WorktreeManager's own doc comment for why that's a named fallback, not
  // a silent gap.
  const worktrees = new WorktreeManager(resolve(dataDir, "worktrees"), defaultWorkspaceIo());
  // T2.4: the queue + its REST routes are always real and reachable
  // (config.requireStepApprovals only controls whether SessionManager
  // actually gates steer(prompt) behind it) — see HubConfig's own doc
  // comment for why the gate itself defaults off.
  const { approvals, operations } = wireApprovals({ db });
  // T4.1/ADR-0009: empty by default (HubConfig.reportingSinks.default([])) —
  // no digests, no new network egress unless an operator explicitly
  // configures a sink module.
  const reportingSinks = await loadReportingSinks(config.reportingSinks, configPath);
  if (reportingSinks.length > 0) {
    logger.info("reporting sinks configured", { count: reportingSinks.length });
  }
  // ADR-0011 Erweiterung: mirror sessions read the same store the
  // discovery scan uses — one resolved path, two features.
  const opencodeDataDir = config.discovery.opencodeDataDir ? resolve(config.discovery.opencodeDataDir) : discovery.feature.api.defaultOpencodeDataDir();
  // T7.10 + EPIC-P67 T67.3: Settings müssen vor dem SessionManager stehen —
  // dessen Main-Sync-Resolver (Stufe 1, ADR-0088) liest sie je Session-Start.
  const settings = new SettingsStore(db);
  const vault = wireVault({ db, dataDir, projectRoots: config.projectRoots, settings });
  const mainSyncService = new MainSyncSettingsService(settings);
  // BUG-0272 (ADR-0116): Pforte pro Modell-Endpoint. Ein Einzelslot-Dienst wie
  // Strata hat EINEN Kontext (hier 262 144 Token) für alle Sitzungen; ohne Pforte
  // verdrängen sie sich im KV und melden Kontextüberlauf. Konfiguriert über
  // `inference.gate` — ohne Eintrag bleibt jeder Endpoint ungedeckelt wie zuvor.
  const inferenzPforte = wireInferencePforte(config, logger);
  // T7.2 / ADR-0018 §3 + T7.9 / ADR-0024 + T8.3 / ADR-0026 + T101.19:
  // Gatekeeper, Assistent und Push vor wireSessions — keine enable*-Nachinjektion.
  const loopHost = config.server.host === "0.0.0.0" ? "127.0.0.1" : config.server.host;
  const gk = config.gatekeeper;
  // EPIC-P106 T106.74: Schlüssel-I/O und Modellbindung liegen in composition/gatekeeper.ts.
  const gatekeeper = await wireGatekeeper({ config: gk, pforte: config.inference?.gate ? inferenzPforte : null, logger });
  const assistantModel = await wireAssistantModel({ assistant: config.assistant.model ?? gk.model, pforte: config.inference?.gate ? inferenzPforte : null });
  const push = wirePush({ db, settings, options: { hostId: config.hostId ?? toHostId(hostname()), subject: config.push.subject, preferredHosts: config.push.preferredHosts } });
  const tessdataDir = config.ocr.tessdataDir ? resolve(config.ocr.tessdataDir) : undefined;
  const attachments = wireAttachments({ db, dataDir: resolve(dataDir, "attachments"), extractOptions: () => ({ gemini: settings.gemini(), ...(tessdataDir ? { tessdataDir } : {}) }) });
  return { sttConfig, discovery, accessFile, access, accessProposals, db, store, identity, runner, registry, fabric, worktrees, approvals, operations, reportingSinks, opencodeDataDir, settings, vault, mainSyncService, inferenzPforte, loopHost, gatekeeper, assistantModel, push, tessdataDir, attachments };
}
