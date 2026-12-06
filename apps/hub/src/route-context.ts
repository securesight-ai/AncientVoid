import type { HubSwarm } from "./features/swarm/presentation/index.ts";
import type { TeamPairingService } from "./features/team/presentation/team-pairing-service.ts";
import type { FastifyRequest } from "fastify";
import type { ConnectionsApi } from "./features/connections/application/api.ts";
import type { AccessWatch, AdapterRegistry, AiMetricsSampler, ApprovalService, AttachmentStore, AutomationService, BrowserService, ClaudeLive, DarkFactory, DarkTriggers, DeviceService, FabricService, HostMetricsService, HubDatabase, InferenceTracker, MainSyncSettingsService, OperationStore, ProbeRunner, ReviewStore, ScanService, SessionsService, SettingsStore } from "@ancientvoid/core";
import type { CommandsApi } from "./features/commands/application/api.ts";
import type { SkillsApi } from "./features/skills/application/api.ts";
import type { SkillOrAgent } from "@ancientvoid/contracts";
import type { TokenServiceApi, WebAuthnStoreApi } from "./features/identity/application/api.ts";
import type { PlannerModelConfig } from "./features/commands/application/model.ts";
import { KnowledgeService, nativeOpenCommand, LoopRegistry, type SessionTextIndex } from "@ancientvoid/core";
import type { ForgeService } from "./features/forge/presentation/forge-service.ts";
import type { StatisticsService } from "./features/statistics/presentation/statistics.service.ts";
import type { ExternalJobsService } from "./features/automations/presentation/external-jobs.ts";
import { DEFAULT_HOST_ID } from "@ancientvoid/contracts";
import type { AccessState, ActionDefinition, HubMetrics, HubHealthReport, HubMemoryCheck, DiscoverySource, SessionRecord } from "@ancientvoid/contracts";
import { TMUX_PREFIX } from "@ancientvoid/workers";
import { extractToken } from "./platform/auth.ts";
import { createWebAuthnRoutes, type WebAuthnConfig } from "./features/identity/presentation/webauthn.ts";
import type { DiagnosticsApi, ProjectTrustPort } from "./features/diagnostics/application/api.ts";
import {
  sessionAuthFrom,
  sessionContextFrom,
  type SessionAuth,
} from "./shared/session/index.ts";

/** Ein Peer, wie die lesenden Routen ihn ansprechen: Adresse und Kopplungs-Token. */
/** T106.9: Probe-Form des EventStores — formerly the core’s HealthStore type. */
export type HealthStorePort = { probe(): Promise<void> };

/** T106.9: Input des Health-Sammlers — die gebundene Funktion kommt aus der Composition (observability). */
export interface CollectHealthInput {
  startedAt: number;
  sessions: SessionsService;
  registry: AdapterRegistry;
  store?: HealthStorePort;
  memory?: () => HubMemoryCheck;
}

export interface FleetPeerAddress {
  hostId: string;
  url: string;
  token: string;
}

/** Die Peers dieses Hubs, wie die lesenden Routen sie brauchen (aimetrics, hostmetrics, search). Implementierung: fleet, gebunden in createHubApp. */
interface FleetPeers {
  peers(): FleetPeerAddress[];
}

/** What the HTTP modules get from the hub (ADR-0020). */
export interface RouteDeps {
  pwaDir?: string;
  /** T7.10: uploaded files (optional — a hub without them refuses attachment ids). */
  attachments?: AttachmentStore;
  /** EPIC-P97 (ADR-0137): the secrets file; without it the route answers 501. */
  access?: { state(): AccessState };
  accessWatch?: AccessWatch;
  /** ADR-0060: Hub-Einstellungen (Register eigener Modelle). */
  settings?: SettingsStore;
  /** EPIC-P106 T106.71: Verbindungs-Registry und Modellregister kommen aus der Composition (D1). */
  connections?: ConnectionsApi;
  /** EPIC-P67 T67.3: Main-Sync-Einstellungen (config-Tabelle) — fehlt in Tests vor T7.10 → 501. */
  mainSync?: MainSyncSettingsService;
  /**
   * EPIC-P101 T101.22: Sessions-API (kein `sessions: SessionManager` mehr).
   * E2-Leseport wird in createRouteContext abgeleitet.
   */
  session: SessionsService;
  /** EPIC-P101 T101.21: Auth-Port (E2); Default aus `tokens`. */
  sessionAuth?: SessionAuth;
  tokens: TokenServiceApi;
  /** EPIC-P106 T106.42: der Datenbankgriff der Composition (Entwürfe, fleet). */
  db: HubDatabase;
  registry: AdapterRegistry;
  projectRoots?: string[];
  /** EPIC-P106 T106.25: die Skills-API mit eingespielten Projekt-Wurzeln (composition/skills.ts). */
  skills: SkillsApi;
  /** T2.4/EPIC-P2: optional, like SessionManager's worktrees/approvals
   * wiring — a hub without an ApprovalService configured just doesn't
   * expose the queue routes (501, not a crash). */
  approvals?: ApprovalService;
  /** EPIC-P106 T106.4 (B1): OperationStore aus der Composition (T74.6: dieselbe Instanz
   * wie in sessions und scan). Wie `approvals` optional — ein Hub ohne ihn hat keine
   * Freigabe-Operationen für Knowledge-Notizen, aber keinen Absturz. */
  operations?: OperationStore;
  /** T2.5: optional — a hub without WebAuthn configured doesn't expose
   * the passkey routes (501), same pattern as approvals above. */
  webauthn?: { store: WebAuthnStoreApi; config: WebAuthnConfig };
  /** T3.9: optional — omitting it disables POST /api/prompt-optimizer/
   * feedback (501), same pattern as above. */
  dataDir?: string;
  /** Real user request (2026-09-19): surfaces a real `tmux attach`
   * command on a session when the worker runner is genuinely tmux —
   * see HubAppDeps's own doc comment for the full reasoning. */
  workerRunnerKind?: string;
  store?: HealthStorePort;
  /** T106.9: die gebundene Observability-Funktion aus der Composition — ohne sie ist /api/health rot, nicht still. */
  collectHealth?: (input: CollectHealthInput) => Promise<HubHealthReport>;
  metrics?: HubMetrics;
  startedAt?: number;
  /** ADR-0012: external read-only session sources mixed into GET /api/discovery. */
  discoverySources?: DiscoverySource[];
  /** EPIC-P15 T15.4: which Claude sessions are open at the PC (optional: no CLI, no hint). */
  claudeLive?: ClaudeLive;
  /** Injected in tests. Production uses spawnProbeRunner. */
  probeRunner?: ProbeRunner;
  /** EPIC-P6: this hub's host id in the fleet. */
  hostId?: string;
  /** 2026-10-26: readable name for fleet views (hostname by default). */
  hostLabel?: string;
  /** T9.2: local model for text commands and text edits (ADR-0027). */
  assistantModel?: PlannerModelConfig;
  /** EPIC-P106 T106.20: die Planer-API mit gebundenem Modell-Tor (composition/commands.ts). */
  commands: CommandsApi;
  /** T7.6: actions from hub.config.json (`actions`). */
  actions?: ActionDefinition[];
  /** EPIC-P19: Loops (Dark Factory). Ohne Angabe: der Katalog, noch ohne angebundene Connectors. */
  loops?: LoopRegistry;
  /** EPIC-P36: Review-Notizen zur Diff-Ansicht (Journal+Snapshot, ADR-0055).
   * Ohne Angabe antworten die Review-Routen 501-artig (siehe Approvals-Muster). */
  reviews?: ReviewStore;
  /** EPIC-P46 (ADR-0058 §9): Projekt-Freigaben für Diagnose-Prüfer; ohne Angabe läuft kein Projektcode. */
  trust?: ProjectTrustPort;
  /** EPIC-P106 T106.43: Diagnoseverfahren des Features `diagnostics`. */
  diagnostics: DiagnosticsApi;
  /** EPIC-P39 (ADR-0059): Browser-Arbeitsplatz; ohne Angabe 501. */
  browser?: BrowserService;
  /** EPIC-P42 (ADR-0067): Android-Testgeräte; ohne Angabe 501. */
  devices?: DeviceService;
  /** EPIC-P37 (ADR-0056): Forge-Dienst (GitLab im Session-Kontext) — ohne
   * Angabe antworten die Forge-Routen ehrlich mit "nicht eingerichtet". */
  forge?: ForgeService;
  /** EPIC-P41 (ADR-0064): Automationen — ohne Angabe ehrliche Abschaltung (501). */
  automations?: AutomationService;
  /** EPIC-P91 (ADR-0129): Bremsen und Auslöser der Dark Factory — ohne Angabe 501. */
  darkFactory?: DarkFactory;
  darkTriggers?: DarkTriggers;
  /** EPIC-P96 T96.11: Fabric-Observability — ohne Angabe 501. */
  fabric?: FabricService;
  /** EPIC-P73 (ADR-0094): Forge-Token-Dateien aus der Config — die PWA darf
   * Tokens eintragen (Datei schreiben), sie aber nie zurücklesen. */
  forgeTokens?: { githubTokenFile?: string };
  /** EPIC-P74 (ADR-0096): Wissensquellen — ohne Angabe aus `settings` gebaut, ohne beides 501. */
  knowledge?: KnowledgeService;
  /** EPIC-P80 (ADR-0118): Pentest-Scan — ohne Konfiguration erklären die Routen die Lage (K10). */
  scan?: ScanService;
  /** EPIC-P73 (ADR-0094): externe Auto-Jobs (GitHub-Actions, Issue-Bridge) —
   * immer vorhanden; ohne Quellen antwortet der Endpunkt ehrlich leer. */
  externalJobs?: ExternalJobsService;
  swarm?: HubSwarm;
  /** EPIC-P83 (ADR-0118 §7): Kopplungsdienst — nur mit `team.listen` vorhanden. */
  teamPairing?: TeamPairingService;
  /** EPIC-P59 (ADR-0078): Sampler für die Metrik-Seite; ohne Angabe leere Quelle-Liste. */
  aimetrics?: AiMetricsSampler;
  /** EPIC-P79 (ADR-0125): Tracker für die Token-Tempo-Seite. */
  inference?: InferenceTracker;
  /** Suche (Nachschärfe 2026-11-22): Volltextindex über die Sessiontexte.
   * Ohne Angabe antworten die Session-Routen 501 — wie bei approvals, die
   * ein Hub ohne Konfiguration ebenfalls nicht anbietet. */
  search?: { transcript: SessionTextIndex };
  /** EPIC-P56 T56.3: Statistik-Rollup für die Statistik-Seite; ohne Angabe ehrlich 501. */
  statistics?: StatisticsService;
  /** EPIC-P59 Nachtrag: Peer-Liste für Merge in GET /api/aimetrics. */
  fleet?: FleetPeers;
  /** Peer-Reports mergen (Default true, wenn aiMetrics gesetzt). */
  aimetricsMergePeers?: boolean;
  /** EPIC-P81 (ADR-0117): Host-Metriken; ohne Angabe leere Host-Liste. */
  hostMetrics?: HostMetricsService;
  hostMetricsMergePeers?: boolean;
}

/**
 * Shared by every module's routes: the hub's dependencies plus the few
 * helpers several modules need (caller label, attach command, skill
 * catalog). Built once in routes.ts.
 */
export function createRouteContext(deps: RouteDeps) {
  const projectRoots = deps.projectRoots ?? [];
  const sessionCtx = sessionContextFrom(deps.session);
  const sessionAuth = deps.sessionAuth ?? sessionAuthFrom(deps.tokens);

  /** The configured root a project lives under, with its base skill
   * catalog in place. BUG-0021: a session started with a skill before
   * anyone listed skills found no catalog and ran a shorter extends chain. */
  // EPIC-P106 T106.25: das Verfahren wohnt jetzt im Feature skills (dort wird auch die
  // Basis-Skill-Anlage gemacht, BUG-0021) — der Kontext reicht es nur durch.
  const catalogRootFor = (project: string): Promise<string | undefined> => deps.skills.catalogRootFor(project);
  const skillsFor = (project: string): Promise<SkillOrAgent[]> => deps.skills.skillsFor(project);
  const webauthnRoutes = deps.webauthn ? createWebAuthnRoutes(deps.webauthn.store, deps.webauthn.config) : null;
  // T3.8: dedup concurrent ensureIndexed() calls for the same project — a
  // first-time index can take real minutes; without this, rapid repeated
  // searches while indexing would each kick off their own `qmd embed`.
  const indexingInFlight = new Map<string, Promise<void>>();
  // T2.8 (EPIC-P2 §2 audit trail "wer-wann-was"): the caller's own device
  // label, identify()d fresh from its already-authHook-verified bearer
  // token on every call — never trusted from anything client-supplied.
  function callerLabel(req: FastifyRequest): string | null {
    const raw = extractToken(req);
    if (!raw) return null;
    return sessionAuth.identify(raw)?.label ?? null;
  }

  // Real user request (2026-09-19): "same session on the phone and my
  // desktop terminal". Already true today — SessionManager.makeContext()
  // always names the worker after the real session id (session-manager.ts),
  // so the tmux pane name is deterministic and never needs plumbing
  // through SessionHandle/adapters. Only shown for a genuinely live
  // session on a genuinely tmux-backed hub — a stopped session's pane is
  // gone, and a `process`-runner hub has no pane to attach to at all.
  //
  // Since ADR-0013 a session between turns is `idle`, so `working` really
  // means a turn — and its pane — is running.
  async function withAttachCmd<T extends SessionRecord>(
    session: T,
  ): Promise<T & { attachCmd?: string; openCmd?: string; worktree?: { path: string; branch: string } }> {
    // T5.5: open the same provider session in its own terminal UI — only
    // while no turn runs here, so hub and terminal never write at once.
    const idle = session.status !== "working" && session.status !== "starting";
    const openCmd = idle
      ? nativeOpenCommand(session.adapter, session.nativeSessionId, sessionCtx.workdirOf(session.id) ?? session.project)
      : null;
    // Where the session's files really are — its own worktree, not the
    // project checkout the user has open in the editor.
    const workdir = sessionCtx.workdirOf(session.id);
    const worktree =
      session.worktreeSha !== null && workdir && workdir !== session.project
        ? { path: workdir, branch: `ancientvoid/${session.id}` }
        : null;
    // ADR-0017: every session of this hub carries this hub's host id.
    const withOpen = { ...session, hostId, ...(openCmd ? { openCmd } : {}), ...(worktree ? { worktree } : {}) };
    if (deps.workerRunnerKind !== "tmux" || session.status !== "working") return withOpen;
    if (!(await sessionCtx.hasLiveWorker(session.id))) return withOpen;
    return { ...withOpen, attachCmd: `tmux attach -t ${TMUX_PREFIX}${session.id}` };
  }

  const startedAt = deps.startedAt ?? Date.now();
  const hostId = deps.hostId ?? DEFAULT_HOST_ID;
  const loops = deps.loops ?? new LoopRegistry();
  // T74.6: einmalig aufgelöst — die Freigaben-Route und die Knowledge-Routen
  // teilen dieselbe Instanz (Freigabe-Antrag und Ausführung nach Entscheidung).
  const knowledge = deps.knowledge ?? (deps.settings ? new KnowledgeService(deps.settings, { ...(deps.operations ? { operations: deps.operations } : {}), ...(deps.approvals ? { approvals: deps.approvals } : {}) }) : null);

  return {
    deps,
    session: sessionCtx,
    sessionAuth,
    loops,
    projectRoots,
    hostId,
    hostLabel: deps.hostLabel,
    startedAt,
    catalogRootFor,
    skillsFor,
    callerLabel,
    withAttachCmd,
    webauthnRoutes,
    indexingInFlight,
    knowledge,
    scan: deps.scan,
  };
}

export type RouteContext = ReturnType<typeof createRouteContext>;
