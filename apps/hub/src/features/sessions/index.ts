/**
 * EPIC-P101 T101.22 — Sessions-Feature (D4: ein Parameter, Felder Pflicht).
 */
import { createSqliteDrafts } from "./infrastructure/sqlite-draft-repository.ts";
import type { FastifyInstance } from "fastify";
import type { HubMetrics } from "@ancientvoid/contracts";
import type { SessionsApi } from "./application/api.ts";
import type { PcLiveLookup, ProjectPathGuard } from "./application/ports.ts";
import type { PullRequestLookup, WorkStateLookup } from "./application/session-samples.ts";
import type { SideAutomationsLookup } from "./presentation/side-status.ts";
import { registerCompactionSettingsRoutes } from "./presentation/compaction.routes.ts";
import { registerHandoverRoutes } from "./presentation/handover.routes.ts";
import { registerSessionsRoutes } from "./presentation/routes.ts";
import { registerSessionRulesRoutes } from "./presentation/session-rules.routes.ts";
import { registerSecondOpinionRoutes } from "./presentation/second-opinion.routes.ts";
import { TailAccess } from "./presentation/tail-access.ts";
import { registerWs } from "./presentation/ws.ts";
import type { SessionsRouteDeps } from "./presentation/route-deps.ts";

export interface SessionsDeps {
  api: SessionsApi;
  /** EPIC-P106 T106.41: Pfadprüfung / Ordner anlegen aus workspace. */
  isProjectPathAllowed: ProjectPathGuard;
  ensureProjectDir: (projectPath: string, roots: readonly string[]) => Promise<{ created: boolean; path: string }>;
}

export interface SessionsFeature {
  api: SessionsApi;
  registerRoutes(app: FastifyInstance, ctx: SessionsRouteDeps, opts?: { pcLive?: PcLiveLookup; sideAutomations?: SideAutomationsLookup; workStates?: WorkStateLookup; pullRequests?: PullRequestLookup }): void;
  registerWs(
    app: FastifyInstance,
    opts: { tokens: ConstructorParameters<typeof TailAccess>[1]; metrics?: HubMetrics },
  ): TailAccess;
}

/** D4: genau ein Parameter. */
export function createSessionsFeature(deps: SessionsDeps): SessionsFeature {
  const { api } = deps;
  return {
    api,
    registerRoutes(app, ctx, opts) {
      registerSessionsRoutes(app, api, ctx, opts?.pcLive, opts?.sideAutomations, {
        isProjectPathAllowed: deps.isProjectPathAllowed,
        ensureProjectDir: deps.ensureProjectDir,
        drafts: createSqliteDrafts(ctx.deps.db),
      }, opts?.workStates, opts?.pullRequests);
      registerCompactionSettingsRoutes(app, ctx);
      registerSessionRulesRoutes(app, { sessions: api });
      registerHandoverRoutes(app, ctx);
      registerSecondOpinionRoutes(app, api);
    },
    registerWs(app, opts) {
      const access = new TailAccess(app, opts.tokens);
      registerWs(app, api, access, opts.metrics);
      return access;
    },
  };
}

export { failedPullRequest, failedWorkState, SessionSampler, type PullRequestLookup, type WorkStateLookup } from "./application/session-samples.ts";

/** EPIC-P112 T112.115: hubctl liest Sitzungen über diese Tür, nicht über tiefe Pfade. */
export { hubctlListSessions, hubctlSessionEvents, hubctlSessionTailOnce, hubctlShowSession } from "./presentation/hubctl.ts";
