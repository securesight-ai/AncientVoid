/** Composition: Feature-Routen (Workspace, Sessions, VCS, Forge, Mockups, Browser, Geräte, Medien, Terminal, Fleet …) — aus app.ts gelöst (EPIC-P106 T106.67). */
import { sideAutomationsFor } from "./side-status-automations.ts";
import { HUB_VERSION } from "./hub-version.ts";
import type { LiveDeps } from "./app-deps.ts";
import { registerUnavailableRoutes, UNAVAILABLE_ROUTES } from "./disabled/unavailable-routes.ts";
import { wireInference } from "./inference.ts";
import { wireChat, wireChatEngineRoutes } from "./chat.ts";
import { registerChatRoutes } from "../features/chat/index.ts";
import type { FastifyInstance } from "fastify";
import { extractToken } from "../shared/session/auth.ts";
import { gitSessionDiff } from "../features/sessions/infrastructure/session-diff.ts";
import { registerForgeRoutes } from "../features/forge/presentation/forge.routes.ts";
import { askFolgefragenModell } from "../features/sessions/application/ask-folgefragen-model.ts";
import { FolgefragenVorrat } from "../features/sessions/application/folgefragen-vorrat.ts";
import { forgeGit } from "./forge.ts";
import { wireVcs } from "./vcs.ts";
import { wireGitGraph } from "./git-graph.ts";
import { wireMockups } from "./mockups.ts";
import { wireConnections } from "./connections.ts";
import { registerHarnessRoutes } from "../features/harness/presentation/harness.routes.ts";
import { registerUnwiredConnectionRoutes } from "../features/connections/presentation/connections.routes.ts";
import { wireGraph } from "./graph.ts";
import { defaultAttachmentsIo, registerAttachmentRoutes, registerLocalFileRoutes } from "../features/attachments/index.ts";
import { guessMime } from "../features/attachments/presentation/mime-guess.ts";
import { registerPushRoutes } from "../features/push/presentation/push.routes.ts";
import { registerSttRoutes, registerTtsRoutes } from "../features/voice/index.ts";
import { wireVoice } from "./voice.ts";
import { defaultTerminalIo, registerTerminalRoutes } from "../features/terminal/index.ts";
import { wireApps } from "./apps.ts";
import { defaultMediaIo, registerMediaRoutes } from "../features/media/index.ts";
import { registerPlayerRoutes } from "../features/player/presentation/player.routes.ts";
import { registerDesktopRoutes } from "../features/desktop/presentation/desktop.routes.ts";
import { wireBrowser } from "./browser.ts";
import { wireDevices } from "./devices.ts";
import { wireFabric } from "./fabric.ts";
import { registerSkillSuggestionRoutes } from "../features/skills/index.ts";
import { wireHostMetrics } from "./hostmetrics.ts";
import { wireAiMetrics } from "./aimetrics.ts";
import { wireReleaseNotes } from "./release-notes.ts";
import { wireAccess } from "./access.ts";
import { registerFleetProxy } from "../features/fleet/infrastructure/fleet-proxy.ts";
import { createTailHandler } from "../features/sessions/presentation/ws.ts";
import type { AppWiring } from "./app-wiring.ts";
import type { RouteDepsVon } from "./route-deps.ts";
import { wireNearbyRoutes } from "./nearby.ts";
import { SessionSampler, type SessionsFeature } from "../features/sessions/index.ts";

export function registerFeatureRoutes(app: FastifyInstance, deps: LiveDeps, w: AppWiring): void {
  const { routeDeps, workspace, fleet, hostId, projectRoots, projectIgnore, sessions, sessionsFeature, callerLabel, loops, withAttachCmd, skills, projectTarget, isProjectPathAllowed } = w;
  workspace.registerProjectRoutes(app, { projectRoots, projectIgnore, sessions, callerLabel });
  registerSkillSuggestionRoutes(app, { skills, projectRoots, isProjectPathAllowed });
  workspace.registerMainSyncRoutes(app, { projectRoots, sessions, callerLabel });
  // T112.116: an den `deps:`-Stellen nur der Ausschnitt, den das Feature deklariert — nie der ganze Sack.
  const beobachter = deps.inference, engineFaehigkeiten = beobachter ? () => beobachter.faehigkeiten() : undefined, hilfsModell = deps.assistantModel, zusatzAnfrage = new FolgefragenVorrat(hilfsModell ? (f: string, a: string) => askFolgefragenModell(hilfsModell, f, a) : undefined);
  const sessionsDeps: RouteDepsVon<SessionsFeature["registerRoutes"]> = { db: deps.db, ...(engineFaehigkeiten ? { faehigkeiten: engineFaehigkeiten } : {}), ...(hilfsModell ? { folgefragen: (id: string, e: readonly { type: string; seq: number; payload: unknown }[]) => zusatzAnfrage.hole(id, e) } : {}), ...(deps.attachments ? { attachments: deps.attachments } : {}), ...(deps.settings ? { settings: deps.settings } : {}), ...(deps.nearby ? { sharePosition: deps.nearby.share.bind(deps.nearby) } : {}) };
  wireNearbyRoutes(app, deps.nearby, sessions);
  sessionsFeature.registerRoutes(app, { sessionDiff: gitSessionDiff, deps: sessionsDeps, sessions, projectRoots, hostId, catalogRootFor: skills.catalogRootFor, callerLabel, withAttachCmd, loops }, { ...(deps.claudeLive ? { pcLive: deps.claudeLive } : {}), sideAutomations: sideAutomationsFor(() => deps.automations?.list() ?? []), workStates: w.workStates, pullRequests: w.pullRequests });
  // EPIC-P123 T123.2: Der eigene Takt misst auch, wenn niemand die Liste liest; ein vorgegebener Leser (Tests) hat keinen.
  const { workStates, pullRequests } = w;
  for (const sampler of [workStates, pullRequests]) {
    if (!(sampler instanceof SessionSampler)) continue;
    sampler.start();
    app.addHook("onClose", async () => sampler.stop());
  }
  wireVcs().registerRoutes(app, {
    projectTarget,
    forgeLinked: (sessionId) => Boolean(routeDeps.forge?.store.getLink(sessionId)),
  });
  registerForgeRoutes(app, { deps: deps.forge ? { forge: deps.forge } : {}, sessions, callerLabel }, forgeGit());
  wireGitGraph().registerRoutes(app, { projectTarget });
  wireMockups().registerRoutes(app, { projectRoots, sessions });
  {
    const connections = routeDeps.settings ? wireConnections({ settings: routeDeps.settings }) : null;
    if (connections) connections.registerRoutes(app, { callerLabel, services: deps.reportServices ?? [], deps: { tokens: deps.tokens, forgeTokens: deps.forgeTokens } });
    else registerUnwiredConnectionRoutes(app);
    registerHarnessRoutes(app, { deps: { registry: deps.registry, probeRunner: routeDeps.probeRunner, ...(deps.accountQuota ? { accountQuota: deps.accountQuota } : {}) }, sessions },
      connections ? { models: connections.api.models, pi: connections.api } : {});
  }
  wireBrowser({ service: deps.browser }).registerRoutes(app, { deps: { ...(deps.attachments ? { attachments: deps.attachments } : {}) }, sessions, callerLabel });
  wireDevices({ service: deps.devices }).registerRoutes(app, { deps: { ...(deps.attachments ? { attachments: deps.attachments } : {}) }, callerLabel });
  wireFabric({ service: deps.fabric ?? null }).registerRoutes(app);
  wireHostMetrics({ service: deps.hostMetrics, mergePeers: deps.hostMetricsMergePeers !== false, peers: fleet.api }).registerRoutes(app);
  if (deps.netz) deps.netz.registerRoutes(app);
  else registerUnavailableRoutes(app, "Netz-Cockpit", UNAVAILABLE_ROUTES.netz);
  wireAiMetrics({ sampler: deps.aimetrics, mergePeers: deps.aimetricsMergePeers ?? false, peers: fleet.api, selfLabel: deps.hostLabel ?? hostId }).registerRoutes(app);
  wireReleaseNotes({ sessions: deps.session, projectRoots }).registerRoutes(app);
  wireGraph().registerRoutes(app, { deps: { ...(deps.dataDir ? { dataDir: deps.dataDir } : {}), trust: routeDeps.trust, diagnostics: routeDeps.diagnostics }, projectRoots, sessions });
  wireAccess({
    file: deps.access, watch: deps.accessWatch,
    proposals: deps.accessProposals ?? null,
    sessionExists: (id) => sessions.get(id) !== undefined,
  }).registerRoutes(app);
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
  if (deps.attachments && deps.settings) registerAttachmentRoutes(app, { attachments: deps.attachments, settings: deps.settings, mimeOf: guessMime, io: defaultAttachmentsIo() });
  else registerUnavailableRoutes(app, "Anhänge", UNAVAILABLE_ROUTES.attachments);
  // Bild-Einfügen unter Linux: Bytes einer lokalen Bilddatei für den Composer.
  if (deps.attachments) registerLocalFileRoutes(app, { projectRoots, io: defaultAttachmentsIo() });
  else registerUnavailableRoutes(app, "Anhänge", UNAVAILABLE_ROUTES.localFiles);
  if (deps.push) registerPushRoutes(app, { push: deps.push, tokens: deps.tokens });
  else registerUnavailableRoutes(app, "Web Push", UNAVAILABLE_ROUTES.push);
  if (deps.desktop) registerDesktopRoutes(app, { desktop: deps.desktop, tokens: deps.tokens });
  else registerUnavailableRoutes(app, "Desktop-Begleiter", UNAVAILABLE_ROUTES.desktop);
  if (deps.media) registerMediaRoutes(app, { ...deps.media, settings: deps.settings, io: defaultMediaIo() });
  else registerUnavailableRoutes(app, "Medien-Analyse", UNAVAILABLE_ROUTES.media);
  if (deps.player) registerPlayerRoutes(app, deps.player);
  else registerUnavailableRoutes(app, "Medien-Hub", UNAVAILABLE_ROUTES.player);
  registerSttRoutes(app, wireVoice({ http: deps.stt?.fetch, engine: deps.sttEngine }).stt(deps.stt, async () => (await workspace.api.discoverProjects(projectRoots, projectIgnore)).projects.map((p) => p.path)));
  if (deps.settings) registerTtsRoutes(app, { settings: deps.settings, tts: wireVoice({ http: deps.ttsFetch }).tts(deps.settings) });
  else registerUnavailableRoutes(app, "Einstellungen", UNAVAILABLE_ROUTES.tts);
  wireInference({ tracker: deps.inference, settings: deps.settings, pforte: deps.inferenzPforte, fetch: deps.inferenceFetch }).registerRoutes(app);
  // Chat-Fassade WP1: Adapter, Projekt und Git-Ordner prüft der Start — passt etwas nicht, nennt er den Grund, statt später eine leere Fläche zu zeigen.
  registerChatRoutes(app, {
    chat: wireChat({
      config: deps.chat,
      projectRoots, registry: deps.registry, db: deps.db,
      verdichtungsQuellen: { sessions: () => deps.session.list(), events: (id) => deps.session.tail(id, 0, Number.MAX_SAFE_INTEGER) },
    }),
  });
  wireChatEngineRoutes(app, deps.chatEngines, callerLabel);
  registerTerminalRoutes(app, deps.terminals, defaultTerminalIo());
  wireApps().registerRoutes(app);
  fleet.registerRoutes(app, { tokens: deps.tokens, hostId, hubVersion: HUB_VERSION, ...(deps.hostLabel ? { hostLabel: deps.hostLabel } : {}) });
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

}