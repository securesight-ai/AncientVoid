import { wireInference } from "./composition/inference.ts";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import fastifyWebsocket from "@fastify/websocket";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { wireCommands } from "./composition/commands.ts";
import { createHarnessFeature } from "./composition/harness.ts";
import { wireSkills } from "./composition/skills.ts";
import { wireDiagnostics } from "./composition/diagnostics.ts";
import { REDACT_LOG_KEYS, DEFAULT_HOST_ID } from "@ancientvoid/contracts";
import { authHook, extractToken } from "./platform/auth.ts";
import { callerLabelOf } from "./platform/auth.ts";
import { createWebAuthnRoutes } from "./features/identity/presentation/webauthn.ts";
import { LoopRegistry } from "./features/loops/application/registry.ts";
import { sessionAuthFrom, sessionContextFrom } from "./shared/session/index.ts";
import { wireAttachCmd } from "./composition/attach-cmd.ts";
import { wireObservability } from "./composition/observability.ts";
import { bindSessionsFeature } from "./composition/sessions.ts";
import { wireWorkspace } from "./composition/workspace.ts";
import { registerSystemRoutes, type SystemRouteDeps } from "./features/system/presentation/system.routes.ts";
import { registerPromptsRoutes } from "./features/prompts/presentation/prompts.routes.ts";
import { registerDiscoveryRoutes } from "./features/discovery/presentation/discovery.routes.ts";
import { registerRunsRoutes } from "./features/runs/presentation/runs.routes.ts";
import { registerNotificationsRoutes } from "./features/notifications/presentation/notifications.routes.ts";
import { registerIdentityRoutes } from "./features/identity/presentation/identity.routes.ts";
import { registerApprovalsRoutes } from "./features/approvals/presentation/approvals.routes.ts";
import { registerSearchRoutes } from "./features/search/presentation/search.routes.ts";
import { registerCodeRoutes } from "./features/code/presentation/code.routes.ts";
import { registerEntireRoutes } from "./features/entire/presentation/entire.routes.ts";
import { registerSwarmRoutes } from "./features/swarm/presentation/swarm.routes.ts";
import { registerTeamPairingRoutes } from "./features/team/presentation/team.routes.ts";
import { registerLoopsRoutes } from "./features/loops/presentation/loops.routes.ts";
import { registerFactoryRoutes } from "./features/factory/presentation/factory.routes.ts";
import { registerCommandRoutes } from "./features/commands/presentation/commands.routes.ts";
import { registerKnowledgeRoutes } from "./features/knowledge/presentation/knowledge.routes.ts";
import { registerScanRoutes } from "./features/scan/presentation/scan.routes.ts";
import { registerReviewsRoutes } from "./features/reviews/presentation/reviews.routes.ts";
import { registerAutomationsRoutes } from "./features/automations/presentation/automations.routes.ts";
import { registerClientReportRoutes } from "./features/diagnostics/presentation/client-report.routes.ts";
import { registerStatisticsRoutes } from "./features/statistics/presentation/statistics.routes.ts";
import { registerForgeRoutes } from "./features/forge/presentation/forge.routes.ts";
import { forgeGit } from "./composition/forge.ts";
import { wireVcs } from "./composition/vcs.ts";
import { wireGitGraph } from "./composition/git-graph.ts";
import { wireMockups } from "./composition/mockups.ts";
import { wireConnections } from "./composition/connections.ts";
import { registerHarnessRoutes } from "./features/harness/presentation/harness.routes.ts";
import { registerUnwiredConnectionRoutes } from "./features/connections/presentation/connections.routes.ts";
import { wireGraph } from "./composition/graph.ts";
import { wireKnowledge } from "./composition/knowledge.ts";
import { registerLocalFileRoutes } from "./features/attachments/presentation/local-files.routes.ts";
import { registerAttachmentRoutes } from "./features/attachments/presentation/attachments.routes.ts";
import { guessMime } from "./features/attachments/presentation/mime-guess.ts";
import { registerPushRoutes } from "./features/push/presentation/push.routes.ts";
import { registerSttRoutes } from "./features/voice/presentation/stt.routes.ts";
import { registerTtsRoutes } from "./features/voice/presentation/tts.routes.ts";
import { registerTerminalRoutes } from "./features/terminal/presentation/terminal.routes.ts";
import { registerMediaRoutes } from "./features/media/presentation/media.routes.ts";
import { registerPlayerRoutes } from "./features/player/presentation/player.routes.ts";
import { registerDesktopRoutes } from "./features/desktop/presentation/desktop.routes.ts";
import { policyHook } from "./platform/policy.ts";
import { wireFleet } from "./composition/fleet.ts";
import { wireBrowser } from "./composition/browser.ts";
import { wireDevices } from "./composition/devices.ts";
import { wireFabric } from "./composition/fabric.ts";
import { wireHostMetrics } from "./composition/hostmetrics.ts";
import { wireAiMetrics } from "./composition/aimetrics.ts";
import { wireReleaseNotes } from "./composition/release-notes.ts";
import { wireAccess } from "./composition/access.ts";
import { registerFleetProxy } from "./features/fleet/presentation/fleet-proxy.ts";
import { createTailHandler } from "./features/sessions/presentation/ws.ts";
declare module "fastify" {
  interface FastifyInstance {
    /** EPIC-P106 T106.2: jede registrierte Route als `METHOD /pfad`, sortiert — liest der Snapshot-Test. */
    routeInventory(): string[];
  }
}

export type { HubAppDeps, VaultHttpRegistration } from "./composition/app-deps.ts";
import type { HubAppDeps } from "./composition/app-deps.ts";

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
  const { mainSync: mainSyncDep, ...depsWithoutMainSync } = deps;
  const workspace = wireWorkspace({ mainSync: mainSyncDep ?? null });
  if (projectRoots.length > 0) {
    // BUG-0009: misconfigured root must warn once, not silently empty the list.
    const { warnings } = await workspace.api.discoverProjects(projectRoots);
    for (const w of warnings) app.log.warn(w);
  }
  const fleet = wireFleet({ db: deps.db, tokens: deps.tokens, ...(deps.fleet ? { api: deps.fleet } : {}) });
  const diagnostics = deps.diagnostics ?? wireDiagnostics(deps.db);
  const hostId = deps.hostId ?? DEFAULT_HOST_ID;
  // EPIC-P106 T106.19: knowledge aus wireKnowledge (Tests injizieren weiter direkt).
  const knowledge =
    deps.knowledge ??
    (deps.settings && deps.approvals && deps.operations
      ? wireKnowledge({ settings: deps.settings, approvals: deps.approvals, operations: deps.operations }).api
      : undefined);
  const routeDeps = { ...depsWithoutMainSync, ...(knowledge ? { knowledge } : {}), probeRunner: createHarnessFeature(deps.probeRunner ? { probeRunner: deps.probeRunner } : {}).probeRunner, projectRoots, diagnostics, trust: deps.trust ?? diagnostics.trust, fleet: fleet.api, commands: wireCommands(deps.inferenzPforte), skills: wireSkills(projectRoots), collectHealth: (input: Parameters<ReturnType<typeof wireObservability>["collectHealth"]>[0]) => wireObservability().collectHealth(input) };
  const sessionsFeature = bindSessionsFeature(deps.session);
  const sessions = deps.session;
  const sessionAuth = deps.sessionAuth ?? sessionAuthFrom(deps.tokens);
  const callerLabel = callerLabelOf(sessionAuth);
  const sessionCtx = sessionContextFrom(sessions);
  const startedAt = deps.startedAt ?? Date.now();
  // EPIC-P19: ohne Angabe der Katalog, noch ohne angebundene Connectors; Loop- und Factory-Routen teilen die Instanz.
  const loops = deps.loops ?? new LoopRegistry();
  const webauthnRoutes = deps.webauthn ? createWebAuthnRoutes(deps.webauthn.store, deps.webauthn.config) : null;
  const withAttachCmd = wireAttachCmd({ sessionCtx, hostId, workerRunnerKind: deps.workerRunnerKind });
  const isProjectPathAllowed = workspace.api.isProjectPathAllowed;
  // T3.8: gleichzeitige ensureIndexed()-Aufrufe je Projekt zusammenlegen — ein Erstindex kann Minuten dauern;
  // ohne das startete jede schnelle Folgesuche ihr eigenes `qmd embed`.
  const indexingInFlight = new Map<string, Promise<void>>();
  const { skills } = routeDeps;
  registerSystemRoutes(app, {
    hostId: hostId,
    hostLabel: routeDeps.hostLabel,
    startedAt: startedAt,
    pwaDir: routeDeps.pwaDir,
    sessions,
    registry: routeDeps.registry,
    store: routeDeps.store,
    metrics: routeDeps.metrics,
    // CollectHealthInput (route-context) ist breiter; die System-Routen brauchen nur die Probe-Form.
    collectHealth: routeDeps.collectHealth as SystemRouteDeps["collectHealth"],
  });
  registerPromptsRoutes(app, {
    assistantModel: routeDeps.assistantModel,
    registry: routeDeps.registry,
    settings: routeDeps.settings,
    dataDir: routeDeps.dataDir,
    knowledge: knowledge ?? null,
    skills: routeDeps.skills,
    catalogRootFor: skills.catalogRootFor,
    projectRoots: projectRoots,
    isProjectPathAllowed: isProjectPathAllowed,
  });
  // EPIC-P106 T106.41: Projekt- und Main-Sync-Routen über wireWorkspace in app.ts (kein RouteDeps.mainSync).
  // Sessions/Handover/Compaction: features/sessions via sessionsFeature (T101.22)
  registerDiscoveryRoutes(app, { sessions, discoverySources: routeDeps.discoverySources });
  registerNotificationsRoutes(app, { sessions });
  registerRunsRoutes(app, { sessions, dataDir: routeDeps.dataDir });
  registerIdentityRoutes(app, {
    tokens: routeDeps.tokens,
    callerLabel: callerLabel,
    webauthnRoutes: webauthnRoutes,
    webauthn: routeDeps.webauthn,
  });
  registerApprovalsRoutes(app, {
    approvals: routeDeps.approvals,
    tokens: routeDeps.tokens,
    sessions,
    callerLabel: callerLabel,
    webauthnRoutes: webauthnRoutes,
    knowledge: knowledge ?? null,
    scan: routeDeps.scan,
  });
  registerSearchRoutes(app, {
    deps: routeDeps,
    projectRoots: projectRoots,
    indexingInFlight: indexingInFlight,
  });
  registerCodeRoutes(app, {
    deps: routeDeps,
    projectRoots: projectRoots,
    sessions,
    callerLabel: callerLabel,
  });
  registerEntireRoutes(app, { dataDir: routeDeps.dataDir, projectRoots: projectRoots, sessions }, isProjectPathAllowed);
  registerSwarmRoutes(app, { sessions, dataDir: routeDeps.dataDir, swarm: routeDeps.swarm });
  registerTeamPairingRoutes(app, { teamPairing: routeDeps.teamPairing });
  registerLoopsRoutes(app, {
    loops: loops,
    projectRoots: projectRoots,
    darkFactory: routeDeps.darkFactory,
    darkTriggers: routeDeps.darkTriggers,
    isProjectPathAllowed: isProjectPathAllowed,
  });
  registerFactoryRoutes(app, {
    sessions,
    hostId: hostId,
    projectRoots: projectRoots,
    catalogRootFor: skills.catalogRootFor,
    callerLabel: callerLabel,
    loops: loops,
    skills: routeDeps.skills,
    isProjectPathAllowed: isProjectPathAllowed,
    ensureProjectDir: workspace.api.ensureProjectDir,
  });
  // EPIC-P106 T106.55: Fabric-Routen über wireFabric in app.ts (kein RouteDeps.fabric).
  registerCommandRoutes(app, {
    commands: routeDeps.commands,
    model: routeDeps.assistantModel,
    session: sessionCtx,
    approvals: routeDeps.approvals,
    callerLabel: callerLabel,
    hostId: hostId,
  });
  registerReviewsRoutes(app, {
    reviews: routeDeps.reviews,
    attachments: routeDeps.attachments,
    sessions,
    callerLabel: callerLabel,
  });
  registerAutomationsRoutes(app, {
    automations: routeDeps.automations,
    externalJobs: routeDeps.externalJobs,
    actions: routeDeps.actions,
    projectRoots: projectRoots,
    sessions,
  });
  registerClientReportRoutes(app, { callerLabel: callerLabel });

  registerStatisticsRoutes(app, { statistics: routeDeps.statistics });
  registerKnowledgeRoutes(app, { knowledge: knowledge ?? null });
  registerScanRoutes(app, { scan: routeDeps.scan });

  workspace.registerProjectRoutes(app, { projectRoots, sessions, callerLabel });
  workspace.registerMainSyncRoutes(app, { projectRoots, sessions, callerLabel });
  sessionsFeature.registerRoutes(app, { deps: routeDeps, sessions, projectRoots, hostId, catalogRootFor: skills.catalogRootFor, callerLabel, withAttachCmd, loops }, deps.claudeLive ? { pcLive: deps.claudeLive } : {});
  wireVcs().registerRoutes(app, {
    projectRoots: projectRoots,
    sessions: sessions,
    forgeLinked: (sessionId) => Boolean(routeDeps.forge?.store.getLink(sessionId)),
  });
  registerForgeRoutes(app, { deps: routeDeps, sessions, callerLabel }, forgeGit());
  wireGitGraph().registerRoutes(app, { projectRoots: projectRoots, sessions: sessions });
  wireMockups().registerRoutes(app, { projectRoots, sessions });
  {
    const connections = routeDeps.settings ? wireConnections({ settings: routeDeps.settings }) : null;
    if (connections) connections.registerRoutes(app, { deps: routeDeps });
    else registerUnwiredConnectionRoutes(app);
    registerHarnessRoutes(app, { deps: routeDeps, sessions },
      connections ? { models: connections.api.models, pi: connections.api } : {});
  }
  wireBrowser({ service: deps.browser }).registerRoutes(app, { deps: routeDeps, sessions, callerLabel });
  wireDevices({ service: deps.devices }).registerRoutes(app, { deps: routeDeps, callerLabel });
  wireFabric({ service: deps.fabric ?? null }).registerRoutes(app);
  wireHostMetrics({ service: deps.hostMetrics, mergePeers: deps.hostMetricsMergePeers !== false, peers: fleet.api }).registerRoutes(app);
  wireAiMetrics({ sampler: deps.aimetrics, mergePeers: deps.aimetricsMergePeers ?? false, peers: fleet.api, selfLabel: deps.hostLabel ?? hostId }).registerRoutes(app);
  wireReleaseNotes({ sessions: deps.session, projectRoots }).registerRoutes(app);
  wireGraph().registerRoutes(app, { deps: routeDeps, projectRoots, sessions });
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
  wireInference({ tracker: deps.inference, settings: deps.settings, pforte: deps.inferenzPforte, fetch: deps.inferenceFetch }).registerRoutes(app);
  registerTerminalRoutes(app, deps.terminals ?? []);
  fleet.registerRoutes(app, { tokens: deps.tokens, hostId, ...(deps.hostLabel ? { hostLabel: deps.hostLabel } : {}) });
  {
    const tailAccess = sessionsFeature.registerWs(app, {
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
