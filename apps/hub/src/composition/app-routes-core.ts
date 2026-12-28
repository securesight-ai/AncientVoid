/**
 * Composition: Kern-Routen (System, Prompts, Identität, Freigaben, Suche, Code, Loops, Kommandos …) (aus app.ts gelöst, EPIC-P106 T106.67).
 */
import type { LiveDeps } from "./app-deps.ts";
import type { FastifyInstance } from "fastify";
import { registerSystemRoutes, type SystemRouteDeps } from "../features/system/index.ts";
import { registerPromptsRoutes } from "../features/prompts/index.ts";
import { wireSystem } from "./system.ts";
import { wirePrompts } from "./prompts.ts";
import { registerDiscoveryRoutes } from "../features/discovery/presentation/discovery.routes.ts";
import { wireRunsLauncher } from "./runs.ts";
import { registerNotificationsRoutes } from "../features/notifications/presentation/notifications.routes.ts";
import { registerIdentityRoutes } from "../features/identity/presentation/identity.routes.ts";
import { registerApprovalsRoutes } from "../features/approvals/presentation/approvals.routes.ts";
import { peerGetJson } from "../features/search/infrastructure/peer-get-json.ts";
import { registerSearchRoutes } from "../features/search/presentation/search.routes.ts"; import { createProjectSearch, defaultSearchIo } from "../features/search/index.ts";
import { defaultCodeIo } from "../features/code/index.ts";
import { registerCodeRoutes } from "../features/code/presentation/code.routes.ts";
import { registerEntireRoutes } from "../features/entire/presentation/entire.routes.ts";
import { registerSwarmRoutes } from "../features/swarm/presentation/swarm.routes.ts";
import { registerTeamPairingRoutes } from "../features/team/presentation/team.routes.ts";
import { registerLoopsRoutes } from "../features/loops/presentation/loops.routes.ts";
import { wireFactory } from "./factory.ts";
import { registerCommandRoutes } from "../features/commands/presentation/commands.routes.ts";
import { registerKnowledgeRoutes } from "../features/knowledge/presentation/knowledge.routes.ts";
import { registerScanRoutes } from "../features/scan/index.ts";
import { registerReviewsRoutes } from "../features/reviews/presentation/reviews.routes.ts";
import { defaultAutomationsIo } from "../features/automations/index.ts";
import { registerAutomationsRoutes } from "../features/automations/presentation/automations.routes.ts";
import { registerClientReportRoutes } from "../features/diagnostics/presentation/client-report.routes.ts";
import { registerFormatterRoutes } from "../features/diagnostics/presentation/formatters.routes.ts";
import { registerStatisticsRoutes } from "../features/statistics/presentation/statistics.routes.ts";
import type { AppWiring } from "./app-wiring.ts";
import type { RouteDepsVon } from "./route-deps.ts";
import { gitSessionDiff } from "../features/sessions/infrastructure/session-diff.ts";

export function registerCoreRoutes(app: FastifyInstance, deps: LiveDeps, w: AppWiring): void {
  const { routeDeps, workspace, hostId, projectRoots, sessions, callerLabel, sessionCtx, startedAt, loops, webauthnRoutes, isProjectPathAllowed, projectTarget, indexingInFlight, knowledge, skills } = w;
  registerSystemRoutes(app, {
    ...wireSystem(),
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
    ...wirePrompts(),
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
  wireRunsLauncher({ dataDir: routeDeps.dataDir, log: (message, error) => app.log.error({ err: error }, message) }).registerRoutes(app, { sessions });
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
    netzFix: (id) => deps.netz?.traumLauf?.freigegeben(id) ?? { ok: false, detail: "kein Traumzyklus eingerichtet" },
  });
  // T112.116: an den `deps:`-Stellen nur der Ausschnitt, den das Feature deklariert — nie der ganze Sack.
  const searchDeps: RouteDepsVon<typeof registerSearchRoutes> = { fleet: routeDeps.fleet, ...(deps.dataDir ? { dataDir: deps.dataDir } : {}), ...(deps.search ? { search: deps.search } : {}) };
  registerSearchRoutes(app, {
    deps: searchDeps,
    peerGetJson,
    projectRoots: projectRoots,
    indexingInFlight: indexingInFlight, io: defaultSearchIo(), projectSearch: createProjectSearch(defaultSearchIo()),
  });
  const codeDeps: RouteDepsVon<typeof registerCodeRoutes> = { diagnostics: routeDeps.diagnostics, trust: routeDeps.trust, ...(deps.dataDir ? { dataDir: deps.dataDir } : {}), ...(deps.attachments ? { attachments: deps.attachments } : {}), ...(deps.settings ? { settings: deps.settings } : {}), actions: deps.actions };
  registerCodeRoutes(app, {
    io: defaultCodeIo(), sessionDiff: gitSessionDiff, ...w.actionFollow,
    deps: codeDeps,
    projectRoots: projectRoots,
    sessions,
    callerLabel: callerLabel,
  });
  registerEntireRoutes(app, { dataDir: routeDeps.dataDir, projectTarget, env: process.env });
  registerSwarmRoutes(app, { sessions, dataDir: routeDeps.dataDir, swarm: routeDeps.swarm });
  registerTeamPairingRoutes(app, { teamPairing: routeDeps.teamPairing });
  registerLoopsRoutes(app, {
    loops: loops,
    projectRoots: projectRoots,
    darkFactory: routeDeps.darkFactory,
    darkTriggers: routeDeps.darkTriggers,
    isProjectPathAllowed: isProjectPathAllowed,
  });
  wireFactory().registerRoutes(app, {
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
    io: defaultAutomationsIo(), automations: routeDeps.automations,
    externalJobs: routeDeps.externalJobs,
    actions: routeDeps.automationActions,
    projectRoots: projectRoots,
    sessions,
  });
  registerClientReportRoutes(app, { callerLabel: callerLabel });
  registerFormatterRoutes(app, { formatters: routeDeps.diagnostics.formatters });

  registerStatisticsRoutes(app, { statistics: routeDeps.statistics });
  registerKnowledgeRoutes(app, { knowledge: knowledge ?? null });
  registerScanRoutes(app, { scan: routeDeps.scan });
}
