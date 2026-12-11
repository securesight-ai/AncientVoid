import type { FastifyInstance } from "fastify";
import { createRouteContext, type RouteContext, type RouteDeps } from "./route-context.ts";
import type { SessionsService } from "./features/sessions/application/sessions-service.ts";
import type { SessionAuth } from "./shared/session/index.ts";
import type { WorkspaceProjectsApi } from "./features/workspace/application/api.ts";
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

/** Composition of every module's HTTP routes (ADR-0020). */
export function registerRoutes(
  app: FastifyInstance,
  deps: RouteDeps,
  workspace: WorkspaceProjectsApi,
  sessions: SessionsService,
  sessionAuth?: SessionAuth,
): void {
  const ctx: RouteContext = createRouteContext(deps, sessions, sessionAuth);
  registerSystemRoutes(app, {
    hostId: ctx.hostId,
    hostLabel: ctx.hostLabel,
    startedAt: ctx.startedAt,
    pwaDir: deps.pwaDir,
    sessions,
    registry: deps.registry,
    store: deps.store,
    metrics: deps.metrics,
    // CollectHealthInput (route-context) ist breiter; die System-Routen brauchen nur die Probe-Form.
    collectHealth: deps.collectHealth as SystemRouteDeps["collectHealth"],
  });
  registerPromptsRoutes(app, {
    assistantModel: deps.assistantModel,
    registry: deps.registry,
    settings: deps.settings,
    dataDir: deps.dataDir,
    knowledge: ctx.knowledge,
    skills: deps.skills,
    catalogRootFor: ctx.catalogRootFor,
    projectRoots: ctx.projectRoots,
    isProjectPathAllowed: workspace.isProjectPathAllowed,
  });
  // EPIC-P106 T106.41: Projekt- und Main-Sync-Routen über wireWorkspace in app.ts (kein RouteDeps.mainSync).
  // Sessions/Handover/Compaction: features/sessions via sessionsFeature (T101.22)
  registerDiscoveryRoutes(app, { sessions, discoverySources: deps.discoverySources });
  registerNotificationsRoutes(app, { sessions });
  registerRunsRoutes(app, { sessions, dataDir: deps.dataDir });
  registerIdentityRoutes(app, {
    tokens: deps.tokens,
    callerLabel: ctx.callerLabel,
    webauthnRoutes: ctx.webauthnRoutes,
    webauthn: deps.webauthn,
  });
  registerApprovalsRoutes(app, {
    approvals: deps.approvals,
    tokens: deps.tokens,
    sessions,
    callerLabel: ctx.callerLabel,
    webauthnRoutes: ctx.webauthnRoutes,
    knowledge: ctx.knowledge,
    scan: ctx.scan,
  });
  registerSearchRoutes(app, {
    deps,
    projectRoots: ctx.projectRoots,
    indexingInFlight: ctx.indexingInFlight,
  });
  registerCodeRoutes(app, {
    deps,
    projectRoots: ctx.projectRoots,
    sessions,
    callerLabel: ctx.callerLabel,
  });
  registerEntireRoutes(app, { dataDir: deps.dataDir, projectRoots: ctx.projectRoots, sessions }, workspace.isProjectPathAllowed);
  registerSwarmRoutes(app, { sessions, dataDir: deps.dataDir, swarm: deps.swarm });
  registerTeamPairingRoutes(app, { teamPairing: deps.teamPairing });
  registerLoopsRoutes(app, {
    loops: ctx.loops,
    projectRoots: ctx.projectRoots,
    darkFactory: deps.darkFactory,
    darkTriggers: deps.darkTriggers,
    isProjectPathAllowed: workspace.isProjectPathAllowed,
  });
  registerFactoryRoutes(app, {
    sessions,
    hostId: ctx.hostId,
    projectRoots: ctx.projectRoots,
    catalogRootFor: ctx.catalogRootFor,
    callerLabel: ctx.callerLabel,
    loops: ctx.loops,
    skills: deps.skills,
    isProjectPathAllowed: workspace.isProjectPathAllowed,
    ensureProjectDir: workspace.ensureProjectDir,
  });
  // EPIC-P106 T106.55: Fabric-Routen über wireFabric in app.ts (kein RouteDeps.fabric).
  registerCommandRoutes(app, {
    commands: deps.commands,
    model: deps.assistantModel,
    session: ctx.session,
    approvals: deps.approvals,
    callerLabel: ctx.callerLabel,
    hostId: ctx.hostId,
  });
  registerReviewsRoutes(app, {
    reviews: deps.reviews,
    attachments: deps.attachments,
    sessions,
    callerLabel: ctx.callerLabel,
  });
  registerAutomationsRoutes(app, {
    automations: deps.automations,
    externalJobs: deps.externalJobs,
    actions: deps.actions,
    projectRoots: ctx.projectRoots,
    sessions,
  });
  registerClientReportRoutes(app, { callerLabel: ctx.callerLabel });

  registerStatisticsRoutes(app, { statistics: deps.statistics });
  registerKnowledgeRoutes(app, { knowledge: ctx.knowledge });
  registerScanRoutes(app, { scan: ctx.scan });
}
