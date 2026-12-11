/**
 * Eingabe der App-Fabrik `createHubApp` (EPIC-P106 T106.67: aus app.ts gelöst, damit die Routen-Registrierung
 * sie ohne Rückimport kennt). Jedes Feld gehört einem Feature; die Fabrik leitet nichts daraus ab, was sie
 * nicht selbst braucht.
 */
import type { ApprovalsApi, OperationsApi } from "./features/approvals/application/api.ts";
import type { HubSwarm } from "./features/swarm/presentation/index.ts";
import type { ActionDefinition } from "@ancientvoid/contracts";
import type { Pforte } from "./features/inference/application/pforte.ts";
import type { InferenceTracker } from "./features/inference/application/tracker.ts";
import type { PushFacade } from "./features/push/application/api.ts";
import type { HubDatabase } from "./composition/db.ts";
import type { SettingsStore } from "./platform/settings-store.ts";
import type { AdapterRegistry } from "./platform/adapter-registry.ts";
import type { SessionsService } from "./features/sessions/application/sessions-service.ts";
import type { MainSyncSettingsService } from "./features/workspace/application/main-sync-settings.ts";
import type { DarkFactory } from "./features/dark-factory/application/factory.ts";
import type { DarkTriggers } from "./features/dark-factory/application/triggers.ts";
import type { AutomationService } from "./features/automations/application/service.ts";
import type { SessionTextIndex } from "./features/search/application/session-text-index.ts";
import type { ProbeRunner } from "./features/harness/application/api.ts";
import type { LoopRegistry } from "./features/loops/application/registry.ts";
import type { KnowledgeService } from "./features/knowledge/application/knowledge.service.ts";
import type { ForgeServiceApi } from "./features/forge/application/ports.ts";
import type { DiagnosticsApi, ProjectTrustPort } from "./features/diagnostics/application/api.ts";
import type { PlannerModelConfig } from "./features/commands/application/model.ts";
import type { StatisticsService } from "./features/statistics/presentation/statistics.service.ts";
import type { ExternalJobsService } from "./features/automations/presentation/external-jobs.ts";
import type { HubMetrics, DiscoverySource } from "@ancientvoid/contracts";
import type { RelyingPartiesConfig, TokenServiceApi, WebAuthnStoreApi } from "./features/identity/application/api.ts";
import type { ClaudeLiveApi } from "./features/discovery/application/api.ts";
import type { AttachmentApi } from "./features/attachments/application/api.ts";
import type { DesktopFacade } from "./features/desktop/application/api.ts";
import type { AccessInventorySource, AccessStateSource } from "./features/access/application/ports.ts";
import type { FleetApi } from "./features/fleet/application/ports.ts";
import type { SessionAuth } from "./shared/session/index.ts";
import type { TeamPairingService } from "./features/team/presentation/team-pairing-service.ts";
import type { ScanService } from "./features/scan/application/service.ts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AuthOptions } from "./platform/auth.ts";
import type { SttConfig } from "./features/voice/presentation/stt.routes.ts";
import type { TerminalConfigEntry } from "./features/terminal/presentation/terminal.routes.ts";
import type { MediaRouteDeps } from "./features/media/presentation/media.routes.ts";
import type { BrowserService } from "./composition/browser.ts";
import type { DeviceService } from "./composition/devices.ts";
import type { FabricService } from "./composition/fabric.ts";
import type { HostMetricsService } from "./composition/hostmetrics.ts";
import type { AiMetricsSampler } from "./composition/aimetrics.ts";

/** Opaque Vault-HTTP (Composition liefert createVaultFeature); kein Feature-Import hier. */
export interface VaultHttpRegistration {
  registerRoutes(
    app: FastifyInstance,
    opts: { callerLabel(req: FastifyRequest): string | null },
  ): void;
}

import type { PlayerBridge } from "./features/player/application/api.ts";
import type { ReviewStore } from "./features/reviews/application/api.ts";

export interface HubAppDeps {
  /** T7.10: attachments and hub settings (Gemini key). */
  attachments?: AttachmentApi;
  settings?: SettingsStore;
  /** EPIC-P101 T101.14: verdrahtetes Vault-Feature; fehlt → 501. */
  vault?: VaultHttpRegistration;
  /** EPIC-P97 (ADR-0137): the secrets file — without it the route answers 501. */
  access?: AccessStateSource;
  accessWatch?: AccessInventorySource;
  /** T67.3/T106.41: Main-Sync via Feature-Fabrik; ohne Angabe 501. */
  mainSync?: MainSyncSettingsService;
  /** EPIC-P41 (ADR-0064): Automationen — ohne Angabe ehrliche Abschaltung (501). */
  automations?: AutomationService;
  /** EPIC-P73 (ADR-0094): Forge-Token-Dateien aus der Config — die PWA darf
   * Tokens eintragen (Datei schreiben), sie aber nie zurücklesen. */
  forgeTokens?: { githubTokenFile?: string };
  /** EPIC-P74 (ADR-0096): Wissensquellen (Tests injizieren hier ein fetch). */
  knowledge?: KnowledgeService;
  /** EPIC-P73 (ADR-0094): externe Auto-Jobs (GitHub-Actions, Issue-Bridge). */
  externalJobs?: ExternalJobsService;
  swarm?: HubSwarm;
  /** EPIC-P83 (ADR-0118 §7): Kopplungsdienst — nur mit `team.listen` vorhanden. */
  teamPairing?: TeamPairingService;
  /** EPIC-P80 (ADR-0118): Pentest-Scan — ohne Konfiguration erklären die Routen die Lage (K10). */
  scan?: ScanService;
  /** EPIC-P91 (ADR-0129): Bremsen und Auslöser der Dark Factory — ohne Angabe 501. */
  darkFactory?: DarkFactory;
  darkTriggers?: DarkTriggers;
  /** EPIC-P96 T96.11: Fabric-Observability — ohne Angabe 501. */
  fabric?: FabricService;
  /** EPIC-P101 T101.22 / T106.64: Sessions-API (Composition); Routen via bindSessionsFeature. */
  session: SessionsService;
  /** EPIC-P101 T101.21: Auth-Port (E2); Default in createRouteContext. */
  sessionAuth?: SessionAuth;
  tokens: TokenServiceApi;
  /** EPIC-P106 T106.42: der eine Datenbankgriff der Composition (fleet, Entwürfe, Auth). */
  db: HubDatabase;
  registry: AdapterRegistry;
  auth: AuthOptions;
  pwaDir?: string;
  /** T1.5-4: host paths to scan for git repos, offered as session projects. */
  projectRoots?: string[];
  /** T8.3: Web Push (optional — off unless a person enables it). */
  push?: PushFacade;
  /** T10.2: local speech-to-text (ADR-0028). */
  stt?: SttConfig;
  /** EPIC-P75: fetch für die TTS-Routen; BUG-0258: fetch für die Inferenz-Modell-Routen — Tests injizieren hier einen Attrappen-Dienst. */
  ttsFetch?: typeof fetch;
  inferenceFetch?: typeof fetch;
  inference?: InferenceTracker; // EPIC-P79 / ADR-0125 Token-Tempo
  /** BUG-0272 (ADR-0116): Pforte pro Modell-Endpoint — nur gesetzt, wenn
   * `inference.gate` konfiguriert ist. Die Route zeigt, wer auf Strata wartet. */
  inferenzPforte?: Pforte;
  /** ADR-0087: Allowlist für den PWA-Terminal-Tab. */
  terminals?: readonly TerminalConfigEntry[];
  /** EPIC-P11: desktop companion (ADR-0031). */
  desktop?: DesktopFacade;
  /** EPIC-P10.5: video analysis (ADR-0030). */
  media?: Omit<MediaRouteDeps, "settings">;
  /** EPIC-P104 (ADR-0147): Medien-Hub — cliamp-Brücke, ohne Angabe keine Routen. */
  player?: { bridge: PlayerBridge };
  /** T9.2: local model for text commands (ADR-0027). */
  assistantModel?: PlannerModelConfig;
  /** T7.6: registered actions from the config. */
  actions?: ActionDefinition[];
  /** EPIC-P19: Loops / Dark Factories (optional: ohne Angabe nur der gesperrte Katalog). */
  loops?: LoopRegistry;
  /** EPIC-P36: Review-Notizen (Journal+Snapshot, ADR-0055). Ohne Angabe
   * bleiben die Review-Routen aus (501-Muster wie Approvals/WebAuthn). */
  reviews?: ReviewStore;
  /** EPIC-P46 (ADR-0058 §9): Projekt-Freigaben für Diagnose-Prüfer. */
  trust?: ProjectTrustPort;
  /** EPIC-P106 T106.43: die Diagnoseverfahren, an die Häfen der Composition gebunden. */
  diagnostics?: DiagnosticsApi;
  /** EPIC-P39 (ADR-0059): Browser-Arbeitsplatz. */
  browser?: BrowserService;
  /** EPIC-P42 (ADR-0067): Android-Testgeräte — ohne Angabe ehrliche Abschaltung (501). */
  devices?: DeviceService;
  /** EPIC-P37 (ADR-0056): Forge-Dienst — ohne Angabe ehrliche Abschaltung. */
  forge?: ForgeServiceApi;
  /** T2.4: optional, mirrors SessionManager's own optional approvals —
   * omitting it disables the /api/approvals routes (501), not a crash. */
  approvals?: ApprovalsApi;
  /** T74.6/EPIC-P106 T106.4 (B1): OperationStore der Hub-Laufzeit — sessions hält
   * ihn nicht mehr; knowledge und scan bekommen genau diese Instanz. */
  operations?: OperationsApi;
  /** T2.5: optional — omitting it disables the /api/webauthn/* and
   * /api/approvals/:id/webauthn/* routes (501, not a crash). */
  webauthn?: { store: WebAuthnStoreApi; config: RelyingPartiesConfig };
  /** T3.9: local-only storage root for the prompt-optimizer learning-loop
   * feedback file. Omitting it disables POST /api/prompt-optimizer/
   * feedback (501) — same optional pattern as approvals/webauthn above. */
  dataDir?: string;
  /** Real user request (2026-09-19): "same session on the phone and my
   * desktop terminal" — already true today for every tmux-backed worker
   * (ADR-P0-3: workers run in tmux specifically so they're attachable),
   * just never surfaced. `WorkerRunner.kind` ("tmux" | "process") decides
   * whether `GET /api/sessions[/:id]` includes a real `attachCmd` —
   * omitting it (or a non-tmux runner) simply omits the field, never a
   * fabricated command for a runner that has no attachable pane. */
  workerRunnerKind?: string;
  /** ADR-0010: EventStore probe for /api/health and /api/ready. */
  store?: { probe(): Promise<void> };
  metrics?: HubMetrics;
  startedAt?: number;
  discoverySources?: DiscoverySource[];
  /** EPIC-P15 T15.4: which Claude sessions are open at the PC. */
  claudeLive?: ClaudeLiveApi;
  probeRunner?: ProbeRunner;
  /** EPIC-P6: this hub's host id in the fleet (default "local"). */
  hostId?: string;
  /** 2026-10-26: readable host name for fleet views (defaults to hostname). */
  hostLabel?: string;
  /** EPIC-P6: invites and paired peers (default: in the token database). EPIC-P106 T106.6: die API des
   * Features fleet; fehlt sie, baut createHubApp den Store über wireFleet. */
  fleet?: FleetApi;
  /** EPIC-P56 T56.3: Statistik-Rollup der Statistik-Seite (ohne Angabe 501). */
  statistics?: StatisticsService;
  /** Suche (Nachschärfe 2026-11-22): Volltextindex über die Sessiontexte.
   * Ohne Angabe antwortet die Session-Suche 501 statt so zu tun, als gäbe es
   * nichts zu finden. */
  search?: { transcript: SessionTextIndex };
  /** EPIC-P81 (ADR-0117): Host-Metriken; ohne Angabe leere Host-Liste. */
  hostMetrics?: HostMetricsService;
  hostMetricsMergePeers?: boolean;
  /** EPIC-P59 (ADR-0078): Sampler für die Metrik-Seite; ohne Angabe leere Quelle-Liste. */
  aimetrics?: AiMetricsSampler;
  /** Peer-Reports mergen (Default true, wenn aiMetrics gesetzt). */
  aimetricsMergePeers?: boolean;
  /** Tests only: where the request log goes (default stdout). */
  logStream?: { write(message: string): void };
}

