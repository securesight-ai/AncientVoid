import type { ApprovalsApi, OperationsApi } from "./features/approvals/application/api.ts";
import type { HubSwarm } from "./features/swarm/presentation/index.ts";
import type { ActionDefinition } from "@ancientvoid/contracts";
import type { Pforte } from "@ancientvoid/core";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { PushFacade } from "./features/push/application/api.ts";
import fastifyWebsocket from "@fastify/websocket";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { AdapterRegistry, DeviceService, FabricService, HubDatabase, MainSyncSettingsService, SessionsService, SettingsStore } from "@ancientvoid/core";
import type { DarkFactory } from "./features/dark-factory/application/factory.ts";
import type { DarkTriggers } from "./features/dark-factory/application/triggers.ts";
import type { AutomationService } from "./features/automations/application/service.ts";
import type { SessionTextIndex } from "./features/search/application/session-text-index.ts";
import type { ProbeRunner } from "./features/harness/application/api.ts";
import type { LoopRegistry } from "./features/loops/application/registry.ts";
import type { KnowledgeService } from "./features/knowledge/application/knowledge.service.ts";
import type { ForgeServiceApi } from "./features/forge/application/ports.ts";
import { wireCommands } from "./composition/commands.ts";
import { createHarnessFeature } from "./composition/harness.ts";
import { wireSkills } from "./composition/skills.ts";
import { wireDiagnostics } from "./composition/diagnostics.ts";
import type { DiagnosticsApi, ProjectTrustPort } from "./features/diagnostics/application/api.ts";
import type { PlannerModelConfig } from "./features/commands/application/model.ts";
import type { StatisticsService } from "./features/statistics/presentation/statistics.service.ts";
import type { ExternalJobsService } from "./features/automations/presentation/external-jobs.ts";
import type { HubMetrics, DiscoverySource } from "@ancientvoid/contracts";
import { REDACT_LOG_KEYS, DEFAULT_HOST_ID } from "@ancientvoid/contracts";
import type { WebAuthnConfig } from "./features/identity/presentation/webauthn.ts";
import type { TokenServiceApi, WebAuthnStoreApi } from "./features/identity/application/api.ts";
import { authHook, extractToken, type AuthOptions } from "./platform/auth.ts";
import { createRouteContext, type CollectHealthInput, type HealthStorePort, type RouteContext } from "./route-context.ts";
import { wireObservability } from "./composition/observability.ts";
import { wireWorkspace } from "./composition/workspace.ts";
import { registerRoutes } from "./routes.ts";
import type { PcLiveLookup } from "./features/sessions/application/ports.ts";
import type { ClaudeLiveApi } from "./features/discovery/application/api.ts";
import { wireVcs } from "./composition/vcs.ts";
import { wireGitGraph } from "./composition/git-graph.ts";
import { wireMockups } from "./composition/mockups.ts";
import { wireConnections } from "./composition/connections.ts";
import { registerHarnessRoutes } from "./features/harness/presentation/harness.routes.ts";
import { registerUnwiredConnectionRoutes } from "./features/connections/presentation/connections.routes.ts";
import { wireGraph } from "./composition/graph.ts";
import { wireKnowledge } from "./composition/knowledge.ts";
import { registerLocalFileRoutes } from "./features/attachments/presentation/local-files.routes.ts";
import type { AttachmentApi } from "./features/attachments/application/api.ts";
import { registerAttachmentRoutes } from "./features/attachments/presentation/attachments.routes.ts";
import { guessMime } from "./features/attachments/presentation/mime-guess.ts";
import { registerPushRoutes } from "./features/push/presentation/push.routes.ts";
import { registerSttRoutes, type SttConfig } from "./features/voice/presentation/stt.routes.ts";
import { registerTtsRoutes } from "./features/voice/presentation/tts.routes.ts";
import { registerInferenceModelRoutes } from "./features/inference/presentation/inference.routes.ts";
import { registerTerminalRoutes, type TerminalConfigEntry } from "./features/terminal/presentation/terminal.routes.ts";
import { registerMediaRoutes, type MediaRouteDeps } from "./features/media/presentation/media.routes.ts";
import { registerPlayerRoutes } from "./features/player/presentation/player.routes.ts";
import type { DesktopFacade } from "./features/desktop/application/api.ts";
import { registerDesktopRoutes } from "./features/desktop/presentation/desktop.routes.ts";
import { policyHook } from "./platform/policy.ts";
import { wireFleet } from "./composition/fleet.ts";
import { wireBrowser, type BrowserService } from "./composition/browser.ts";
import { wireHostMetrics, type HostMetricsService } from "./composition/hostmetrics.ts";
import { wireAiMetrics, type AiMetricsSampler } from "./composition/aimetrics.ts";
import { wireReleaseNotes } from "./composition/release-notes.ts";
import { wireAccess } from "./composition/access.ts";
import type { AccessInventorySource, AccessStateSource } from "./features/access/application/ports.ts";
import type { FleetApi } from "./features/fleet/application/ports.ts";
import { registerFleetProxy } from "./features/fleet/presentation/fleet-proxy.ts";
import { createTailHandler } from "./features/sessions/presentation/ws.ts";
import type { SessionAuth } from "./shared/session/index.ts";

declare module "fastify" {
  interface FastifyInstance {
    /** EPIC-P106 T106.2: jede registrierte Route als `METHOD /pfad`, sortiert — liest der Snapshot-Test. */
    routeInventory(): string[];
  }
}

/** Opaque Vault-HTTP (Composition liefert createVaultFeature); kein Feature-Import hier. */
export interface VaultHttpRegistration {
  registerRoutes(
    app: FastifyInstance,
    opts: { callerLabel(req: FastifyRequest): string | null },
  ): void;
}

/** Opaque Sessions-HTTP/WS (Composition liefert createSessionsFeature). */
export interface SessionsHttpRegistration {
  registerRoutes(app: FastifyInstance, ctx: RouteContext, opts?: { pcLive?: PcLiveLookup }): void;
  /** Rückgabe: TailAccess (Ticket-Auth für WS). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- opaque; Composition liefert die echte Klasse
  registerWs(app: FastifyInstance, opts: { tokens: TokenServiceApi; metrics?: HubMetrics }): any;
}

import type { PlayerBridge } from "./features/player/application/api.ts";
import type { ReviewStore } from "./features/reviews/application/api.ts";

export interface HubAppDeps {
  /** T7.10: attachments and hub settings (Gemini key). */
  attachments?: AttachmentApi;
  settings?: SettingsStore;
  /** EPIC-P106 T106.71: Verbindungs-Registry und Modellregister aus der Composition (D1). */
  /** EPIC-P101 T101.14: verdrahtetes Vault-Feature; fehlt → 501. */
  vault?: VaultHttpRegistration;
  /** EPIC-P97 (ADR-0137): the secrets file — without it the route answers 501. */
  access?: AccessStateSource;
  accessWatch?: AccessInventorySource;
  /** EPIC-P67 T67.3: Main-Sync-Einstellungen (config-Tabelle) — ohne Angabe 501 auf der Settings-Route. */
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
  /** EPIC-P91 (ADR-0129): Bremsen und Auslöser der Dark Factory — ohne Angabe 501. */
  darkFactory?: DarkFactory;
  darkTriggers?: DarkTriggers;
  /** EPIC-P96 T96.11: Fabric-Observability — ohne Angabe 501. */
  fabric?: FabricService;
  /** EPIC-P101 T101.22: Sessions-API (ersetzt `sessions: SessionManager`). */
  session: SessionsService;
  /** EPIC-P101 T101.22: Feature-Registration für Routen/WS. */
  sessionsFeature?: SessionsHttpRegistration;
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
  webauthn?: { store: WebAuthnStoreApi; config: WebAuthnConfig };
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
  store?: HealthStorePort;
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

/** Masks credentials carried in a URL's query string. */
export function redactUrl(url: string): string {
  return url.replace(/([?&](?:token|access_token|ticket)=)[^&#]*/gi, "$1[redacted]");
}

export async function createHubApp(deps: HubAppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.ANCIENTVOID_LOG ?? "info",
      ...(deps.logStream ? { stream: deps.logStream } : {}),
      // BUG-0028: Keep URL credentials out of the request log.
      serializers: {
        req: (req: FastifyRequest) => ({
          method: req.method,
          url: redactUrl(req.url ?? ""),
          host: req.hostname,
          remoteAddress: req.ip})},
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          ...REDACT_LOG_KEYS.map((key) => `*.${key}`),
        ]}}});
  await app.register(fastifyWebsocket);

  // EPIC-P106 T106.2: Inventar aller Routen, solange sie registriert werden — die Registry (onRoute)
  // muss vor der ersten Route stehen. Nur der Snapshot-Test liest es; kein HTTP darauf.
  const inventory: string[] = [];
  app.addHook("onRoute", (route) => {
    for (const method of typeof route.method === "string" ? [route.method] : route.method) inventory.push(`${method} ${route.url}`);
  });
  app.decorate("routeInventory", () => [...inventory].sort());

  // BUG-0115-Klasse: ein JSON-Content-Type ohne Body (DELETE/POST ohne Nutzlast) ist kein 400,
  // sondern „kein Body“ — sonst scheitern Aktionen still im Client.
  const defaultJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    const text = body.toString();
    if (text === "") return done(null, undefined);
    defaultJson(req, text, done);
  });

  app.addHook("onRequest", authHook(deps.auth));
  // T7.4: after body parsing — a steer's kind decides park vs. prompt.
  app.addHook("preHandler", policyHook(deps.tokens));

  // T101.19/T101.22: Freigabe → Steer (Composition und Tests ohne wireSessions).
  if (deps.approvals) {
    deps.approvals.onDecision(async (request, decidedByLabel) => {
      if (request.status !== "approved" || request.action !== "steer.prompt") return;
      await deps.session.applyApprovedSteer(request.id, decidedByLabel);
    });
  }

  const projectRoots = deps.projectRoots ?? [];
  const workspace = wireWorkspace();
  if (projectRoots.length > 0) {
    // BUG-0009's lesson applied here too: a misconfigured root must not
    // silently degrade to an empty project list — warn at startup, once,
    // with the exact path that failed.
    const { warnings } = await workspace.api.discoverProjects(projectRoots);
    for (const w of warnings) app.log.warn(w);
  }
  const fleet = wireFleet({ db: deps.db, tokens: deps.tokens, ...(deps.fleet ? { api: deps.fleet } : {}) });
  const diagnostics = deps.diagnostics ?? wireDiagnostics(deps.db);
  const hostId = deps.hostId ?? DEFAULT_HOST_ID;
  // EPIC-P106 T106.19: die Wissensquellen-Instanz baut die Composition — settings, Warteschlange
  // und Operations-Protokoll sind schon in der Sammelkiste, die Instanz kommt aus wireKnowledge.
  // Tests injizieren weiterhin direkt, dann bleibt genau ihre Instanz im Spiel.
  const knowledge =
    deps.knowledge ??
    (deps.settings && deps.approvals && deps.operations
      ? wireKnowledge({ settings: deps.settings, approvals: deps.approvals, operations: deps.operations }).api
      : undefined);
  const routeDeps = { ...deps, ...(knowledge ? { knowledge } : {}), probeRunner: createHarnessFeature(deps.probeRunner ? { probeRunner: deps.probeRunner } : {}).probeRunner, projectRoots, diagnostics, trust: deps.trust ?? diagnostics.trust, fleet: fleet.api, commands: wireCommands(deps.inferenzPforte), skills: wireSkills(projectRoots), collectHealth: (input: CollectHealthInput) => wireObservability().collectHealth(input) };
  const routeCtx = createRouteContext(routeDeps);
  registerRoutes(app, routeDeps, workspace.api);
  workspace.registerProjectRoutes(app, routeCtx);
  if (deps.sessionsFeature) {
    deps.sessionsFeature.registerRoutes(app, routeCtx, deps.claudeLive ? { pcLive: deps.claudeLive } : {});
  }
  wireVcs().registerRoutes(app, createRouteContext(routeDeps));
  wireGitGraph().registerRoutes(app, createRouteContext(routeDeps));
  wireMockups().registerRoutes(app, createRouteContext(routeDeps));
  // EPIC-P106 T106.71: connections bindet seine Ports am Einstiegspunkt, nicht über RouteDeps
  // (Sperrklinke #875). harness — noch nicht umgezogen — bekommt die API als Parameter seiner
  // Registrierung. Ohne Einstellungs-Tabelle bleiben die Verbindungs-Routen ehrlich 501.
  {
    const ctx = createRouteContext(routeDeps);
    const connections = routeDeps.settings ? wireConnections({ settings: routeDeps.settings }) : null;
    if (connections) connections.registerRoutes(app, ctx);
    else registerUnwiredConnectionRoutes(app);
    registerHarnessRoutes(app, ctx,
      connections ? { models: connections.api.models, pi: connections.api } : {});
  }
  wireBrowser({ service: deps.browser }).registerRoutes(app, createRouteContext(routeDeps));
  wireHostMetrics({ service: deps.hostMetrics, mergePeers: deps.hostMetricsMergePeers !== false, peers: fleet.api }).registerRoutes(app);
  wireAiMetrics({ sampler: deps.aimetrics, mergePeers: deps.aimetricsMergePeers ?? false, peers: fleet.api, selfLabel: deps.hostLabel ?? hostId }).registerRoutes(app);
  wireReleaseNotes({ sessions: deps.session, projectRoots }).registerRoutes(app);
  // EPIC-P106 T106.75: graph bindet seinen Hafen selbst — kein Feld in RouteDeps (Sperrklinke).
  wireGraph().registerRoutes(app, createRouteContext(routeDeps));
  // EPIC-P106 T106.48: access bindet Datei und Überwachung am Einstiegspunkt — kein Feld in RouteDeps.
  wireAccess({ file: deps.access, watch: deps.accessWatch }).registerRoutes(app);
  if (deps.vault) {
    deps.vault.registerRoutes(app, {
      callerLabel(req) {
        const raw = extractToken(req);
        if (!raw) return null;
        return deps.tokens.identify(raw)?.label ?? null;
      }});
  } else {
    const msg = { error: "Vault ist nicht eingerichtet." };
    for (const path of ["/api/vault/state", "/api/vault/browse", "/api/vault/root", "/api/vault/files", "/api/vault/file"]) {
      app.get(path, async (_req, reply) => reply.code(501).send(msg));
      app.post(path, async (_req, reply) => reply.code(501).send(msg));
      app.put(path, async (_req, reply) => reply.code(501).send(msg));
    }
  }
  if (deps.attachments && deps.settings) registerAttachmentRoutes(app, { attachments: deps.attachments, settings: deps.settings, mimeOf: guessMime });
  // Bild-Einfügen unter Linux: Bytes einer lokalen Bilddatei für den Composer.
  if (deps.attachments) registerLocalFileRoutes(app, { projectRoots });
  if (deps.push) registerPushRoutes(app, { push: deps.push, tokens: deps.tokens });
  if (deps.desktop) registerDesktopRoutes(app, { desktop: deps.desktop, tokens: deps.tokens });
  if (deps.media) registerMediaRoutes(app, { ...deps.media, settings: deps.settings });
  if (deps.player) registerPlayerRoutes(app, deps.player);
  registerSttRoutes(app, deps.stt, async () => (await workspace.api.discoverProjects(projectRoots)).projects.map((p) => p.path));
  if (deps.settings) registerTtsRoutes(app, { settings: deps.settings, ...(deps.ttsFetch ? { fetch: deps.ttsFetch } : {}) });
  if (deps.settings) registerInferenceModelRoutes(app, { settings: deps.settings, ...(deps.inferenceFetch ? { fetch: deps.inferenceFetch } : {}), ...(deps.inferenzPforte ? { pforte: deps.inferenzPforte } : {}) });
  registerTerminalRoutes(app, deps.terminals ?? []);
  fleet.registerRoutes(app, { tokens: deps.tokens, hostId, ...(deps.hostLabel ? { hostLabel: deps.hostLabel } : {}) });
  if (deps.sessionsFeature) {
    const tailAccess = deps.sessionsFeature.registerWs(app, {
      tokens: deps.tokens,
      ...(deps.metrics ? { metrics: deps.metrics } : {})});
    registerFleetProxy(app, {
      fleet: fleet.api,
      hostId,
      sessions: deps.session,
      tailAccess,
      createTailHandler,
      ...(deps.metrics ? { metrics: deps.metrics } : {})});
  }

  if (deps.pwaDir) {
    const resolvedPwaDir = resolve(deps.pwaDir);
    if (existsSync(resolvedPwaDir)) {
      await app.register(fastifyStatic, {
        root: resolvedPwaDir,
        prefix: "/",
        decorateReply: true});
      app.setNotFoundHandler(async (req, reply) => {
        if (req.url.startsWith("/api/")) {
          return reply.code(404).send({ error: "not found" });
        }
        return reply.sendFile("index.html");
      });
    } else {
      // BUG-0009: this used to fail silently — configured but resolved to
      // a directory that doesn't exist (e.g. a relative pwaDir combined
      // with a different CWD than whoever wrote the config assumed), and
      // every non-/api/ request just got a bare 404 with no clue why.
      app.log.warn(
        `pwaDir "${deps.pwaDir}" resolved to "${resolvedPwaDir}", which does not exist — ` +
          "the PWA will not be served (only /api/* routes are registered). " +
          "Check hub.config.json's pwaDir is relative to the directory main.ts is run from.",
      );
    }
  }

  return app;
}

export { WS_PROTOCOL_VERSION } from "@ancientvoid/contracts";
