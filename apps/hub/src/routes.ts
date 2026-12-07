import type { FastifyInstance } from "fastify";
import { commitsAhead, currentBranch, headSha, parseMrUrl, parseRemoteUrl, pushBranch, remoteBranchSha, remoteUrl } from "@ancientvoid/core";

/** EPIC-P106 T106.49: das Git-Plumbing kommt aus dem Kern, das Feature kennt nur seinen Hafen (D1). */
const forgeGit = { parseRemoteUrl, parseMrUrl, remoteUrl, currentBranch, headSha, commitsAhead, remoteBranchSha, pushBranch };
import { createRouteContext, type RouteDeps } from "./route-context.ts";
import { registerAccessRoutes } from "./features/access/presentation/access.routes.ts";
import { registerSystemRoutes } from "./features/system/presentation/system.routes.ts";
import { registerHarnessRoutes } from "./features/harness/presentation/harness.routes.ts";
import { registerPromptsRoutes } from "./features/prompts/presentation/prompts.routes.ts";
import { registerWorkspaceRoutes } from "./features/workspace/presentation/workspace.routes.ts";
import { registerMainSyncSettingsRoutes } from "./features/workspace/presentation/main-sync.routes.ts";
import { registerProjectCreateRoute } from "./features/workspace/presentation/project-create.routes.ts";
import { registerDiscoveryRoutes } from "./features/discovery/presentation/discovery.routes.ts";
import { registerRunsRoutes } from "./features/runs/presentation/runs.routes.ts";
import { registerNotificationsRoutes } from "./features/notifications/presentation/notifications.routes.ts";
import { registerIdentityRoutes } from "./features/identity/presentation/identity.routes.ts";
import { registerApprovalsRoutes } from "./features/approvals/presentation/approvals.routes.ts";
import { registerSearchRoutes } from "./features/search/presentation/search.routes.ts";
import { registerCodeRoutes } from "./features/code/presentation/code.routes.ts";
import { registerEntireRoutes } from "./features/entire/presentation/entire.routes.ts";
import { registerReleaseNotesRoutes } from "./features/release-notes/presentation/release-notes.routes.ts";
import { registerMockupsRoutes } from "./features/mockups/presentation/mockups.routes.ts";
import { registerSwarmRoutes } from "./features/swarm/presentation/swarm.routes.ts";
import { registerTeamPairingRoutes } from "./features/team/presentation/team.routes.ts";
import { registerLoopsRoutes } from "./features/loops/presentation/loops.routes.ts";
import { registerFactoryRoutes } from "./features/factory/presentation/factory.routes.ts";
import { registerFabricRoutes } from "./features/fabric/presentation/fabric.routes.ts";
import { registerCommandRoutes } from "./features/commands/presentation/commands.routes.ts";
import { registerConnectionRoutes } from "./features/connections/presentation/connections.routes.ts";
import { registerKnowledgeRoutes } from "./features/knowledge/presentation/knowledge.routes.ts";
import { registerScanRoutes } from "./features/scan/presentation/scan.routes.ts";
import { registerReviewsRoutes } from "./features/reviews/presentation/reviews.routes.ts";
import { registerForgeRoutes } from "./features/forge/presentation/forge.routes.ts";
import { registerAutomationsRoutes } from "./features/automations/presentation/automations.routes.ts";
import { registerBrowserRoutes } from "./features/browser/presentation/browser.routes.ts";
import { registerDeviceRoutes } from "./features/devices/presentation/device.routes.ts";
import { registerClientReportRoutes } from "./features/diagnostics/presentation/client-report.routes.ts";

import { registerAiMetricsRoutes } from "./features/aimetrics/presentation/aimetrics.routes.ts";
import { registerHostMetricsRoutes } from "./features/hostmetrics/presentation/hostmetrics.routes.ts";
import { registerInferenceRoutes } from "./features/inference/presentation/inference.routes.ts";
import { registerStatisticsRoutes } from "./features/statistics/presentation/statistics.routes.ts";

/** Composition of every module's HTTP routes (ADR-0020). */
export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const ctx = createRouteContext(deps);
  registerSystemRoutes(app, ctx);
  registerHarnessRoutes(app, ctx);
  registerPromptsRoutes(app, ctx);
  registerWorkspaceRoutes(app, ctx);
  registerMainSyncSettingsRoutes(app, ctx);
  registerProjectCreateRoute(app, ctx);
  // Sessions/Handover/Compaction: features/sessions via sessionsFeature (T101.22)
  registerDiscoveryRoutes(app, ctx);
  registerNotificationsRoutes(app, ctx);
  registerRunsRoutes(app, ctx);
  registerIdentityRoutes(app, ctx);
  registerApprovalsRoutes(app, ctx);
  registerSearchRoutes(app, ctx);
  registerCodeRoutes(app, ctx);
  registerEntireRoutes(app, ctx);
  registerReleaseNotesRoutes(app, ctx);
  registerMockupsRoutes(app, ctx);
  registerSwarmRoutes(app, ctx);
  registerTeamPairingRoutes(app, ctx);
  registerLoopsRoutes(app, ctx);
  registerFactoryRoutes(app, ctx);
  registerFabricRoutes(app, ctx);
  registerCommandRoutes(app, ctx, { commands: deps.commands, ...(deps.assistantModel ? { model: deps.assistantModel } : {}) });
  registerReviewsRoutes(app, ctx);
  registerForgeRoutes(app, ctx, forgeGit);
  registerAutomationsRoutes(app, ctx);
  registerBrowserRoutes(app, ctx);
  registerDeviceRoutes(app, ctx);
  registerClientReportRoutes(app, ctx);

  registerAiMetricsRoutes(app, ctx);
  registerHostMetricsRoutes(app, ctx);
  registerInferenceRoutes(app, ctx);
  registerStatisticsRoutes(app, ctx);
  registerConnectionRoutes(app, ctx);
  registerKnowledgeRoutes(app, ctx);
  registerScanRoutes(app, ctx);
  registerAccessRoutes(app, ctx);
}
