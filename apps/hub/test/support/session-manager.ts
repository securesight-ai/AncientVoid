/**
 * EPIC-P106 T106.4 (Kai, Weg A): Tests bauen den SessionManager hierüber statt mit
 * `createSessionsService(...)`. Die Funktionen anderer core-Module bindet diese Test-Hilfe
 * selbst an die echten Implementierungen — wie `apps/hub/src/composition/session-collaborators.ts`
 * im Hub (Tests dürfen composition/ nicht importieren, D3). Vollständig hält beide Bindungen
 * das gemeinsame Interface `SessionCollaborators`. Ein Test kann `collaborators` überschreiben,
 * um eine Abhängigkeit gezielt zu ersetzen.
 */
import { deriveTurnMetrics } from "../../src/features/runs/application/derive.ts";
import { refuseSpec, refuseSteer } from "@ancientvoid/contracts";
import { dedupeDiscovered, filterDiscovered, pageDiscovered } from "../../src/features/discovery/domain/dedupe.ts";
import { createDiscoveryFeature, defaultDiscoveryIo, defaultOpencodeDataDir } from "../../src/features/discovery/index.ts";
import { measureEvaluationPhase, readEvaluation } from "../../src/features/runs/application/evaluation.ts";
import { TurnMetricStore } from "../../src/features/runs/infrastructure/turn-metric-store.ts";
import { AccessNotices } from "../../src/features/access/application/access-notices.ts";
import { accessHint } from "../../src/features/access/domain/access-hint.ts";
import { secretHold } from "../../src/features/access/domain/secret-hold.ts";
import type { HubDatabase } from "../../src/composition/db.ts";
import type { SessionsService as SessionManager } from "../../src/features/sessions/application/sessions-service.ts";
import { createSessionsService } from "../../src/composition/sessions-service.ts";
import type {
  EventLog,
  OperationsJournal,
  SessionCollaborators,
} from "../../src/features/sessions/application/ports.ts";
import type { SessionsOptions as SessionManagerOptions } from "../../src/features/sessions/application/sessions-options.ts";
import { SqliteSessionRepository } from "../../src/features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSqliteNotifications } from "../../src/features/sessions/infrastructure/sqlite-notification-repository.ts";
import { createSessionQueue } from "../../src/features/sessions/infrastructure/sqlite-session-queue.ts";
import { redactEvent } from "../../src/features/sessions/infrastructure/eventstore.ts";
import { sessionIoPorts } from "../../src/composition/session-io-ports.ts";
import { foldWorkspaceState } from "../../src/features/workspace/domain/fold-workspace-state.ts";
import {
  canonicalCheckout,
  CheckoutUnusableError,
  checkoutState,
  CheckoutLeaseStore,
  classifyFetchError,
  createNodeWorkspaceIo,
  fetchMainBranch,
  gateManifest,
  MainSyncEngine,
  ManifestApprovalStore,
  originRemoteUrl,
  resolveMainBranch,
  resolveManifest,
  ServiceSupervisor,
  WorkspaceRuntime,
} from "../../src/features/workspace/index.ts";

import {
  notificationFor,
  notificationHorizonCutoff,
  parseNotificationAction,
  parseNotificationParams,
  projectName,
} from "./notifications-double.ts";

/**
 * EPIC-P106 T106.4 Teil 3b (B1): die Workspace- und Freigabe-Objekte entstehen hier
 * genau wie in der Hub-Composition — einmal pro SessionManager, geteilte Identität
 * (Lease-Generation, Setup-Journal, OperationStore-Gedächtnis).
 */
function testWorkspaceCollaborators(db: HubDatabase, events: EventLog): SessionCollaborators["workspace"] {
  const io = createNodeWorkspaceIo(process.env);
  const services = new ServiceSupervisor(createSqliteServiceRows(db), events, events.directory(), io);
  const manifestApprovals = new ManifestApprovalStore(createSqliteManifestApprovals(db));
  return {
    runtime: new WorkspaceRuntime(createSqliteWorkspaceJournal(db), events, services, io),
    services,
    manifestApprovals,
    checkoutLeases: new CheckoutLeaseStore(createSqliteCheckoutLeases(db)),
    mainSyncEngine: () => new MainSyncEngine({ io }),
    resolveManifest: (p, b) => resolveManifest(p, b, io),
    gateManifest: (resolved, project, baseSha) => gateManifest(resolved, project, baseSha, manifestApprovals),
    foldWorkspaceState,
    canonicalCheckout: (p) => canonicalCheckout(p, io),
    isUnusableCheckout: (err: unknown) => err instanceof CheckoutUnusableError,
    checkoutState: (c) => checkoutState(c, io),
    resolveMainBranch: (p, s) => resolveMainBranch(p, s, io),
    fetchMainBranch: (p, b, t) => fetchMainBranch(p, b, t, io),
    classifyFetchError,
    originRemoteUrl: (p) => originRemoteUrl(p, io),
  };
}

import { resolveSkillChain, withSkillChain } from "../../src/features/skills/infrastructure/skill-chain.ts";

export function testSessionCollaborators(
  db: HubDatabase,
  events: EventLog,
  operations: OperationsJournal,
  artifactHelpers?: Partial<SessionCollaborators["artifacts"]>,
  notificationHelpers?: Partial<SessionCollaborators["notifications"]>,
): SessionCollaborators {
  return {
    discovery: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta: createDiscoveryFeature({ claudeCommand: "claude", io: defaultDiscoveryIo() }).api.readOpenCodeMirrorDelta },
    skills: { resolveSkillChain, withSkillChain },
    // EPIC-P106 T106.56: die Fläche wohnt im Hub; Kern-Tests stehen auf dem Doppel, Hub-Tests
    // reichen die echten Verfahren nach (Muster artifactHelpers).
    notifications: {
      notificationHorizonCutoff, notificationFor, projectName, parseNotificationAction, parseNotificationParams,
      ...notificationHelpers,
    },
    // EPIC-P106 T106.17: die Helfer wohnen im Feature `artifacts` (apps/hub), das core nicht
    // importieren darf. Tests, die ihr Verhalten prüfen, reichen sie über artifactHelpers nach.
    artifacts: { namedPathsOfText: () => [], writtenPathsOfToolUse: () => [], relativeHint: () => null, ...artifactHelpers },
    harness: { refuseSteer, refuseSpec },
    access: { secretHold, accessHint, notices: (options) => new AccessNotices(options) },
    runs: { turnMetrics: (db) => new TurnMetricStore(db as HubDatabase), deriveTurnMetrics, readEvaluation, measureEvaluationPhase },
    approvals: { operations },
    workspace: testWorkspaceCollaborators(db, events),
  };
}

/** Diese Häfen bindet die Test-Hilfe selbst; ein Test reicht nur nach, was er austauschen will. */
type GebundeneHaefen = "repo" | "notifications" | "queue" | "pathExists" | "purgeSessionFiles" | "terminateSessionProcesses" | "readNativeIdFromWorkerLog" | "sha256Hex" | "sessionInputs";

export type TestSessionManagerOptions = Omit<SessionManagerOptions, "collaborators" | "db" | GebundeneHaefen> & Partial<Pick<SessionManagerOptions, GebundeneHaefen>> & {
  db: HubDatabase;
  collaborators?: SessionManagerOptions["collaborators"];
  /** Die realen artifacts-Helfer aus dem Feature — für Tests, die ihr Verhalten prüfen (T106.17). */
  artifactHelpers?: Partial<SessionCollaborators["artifacts"]>;
  /** Die echten notifications-Verfahren der Hub-Fläche — für Tests, die echte Meldungstexte prüfen (T106.56). */
  notificationHelpers?: Partial<SessionCollaborators["notifications"]>;
};

export function createSessionManager(opts: TestSessionManagerOptions): SessionManager {
  // Dieselbe OperationStore-Instanz für sessions und seine Injektion (T74.6/ADR-0019).
  const { operations } = hubApprovals(opts.db as HubDatabase);
  return createSessionsService({
    ...opts,
    // T106.63/64: Infra nur aus composition/Tests — Default wie wireSessions.
    repo: opts.repo ?? new SqliteSessionRepository(opts.db),
    notifications: opts.notifications ?? createSqliteNotifications(opts.db),
    queue: opts.queue ?? createSessionQueue(opts.db),
    redactEvent: opts.redactEvent ?? redactEvent,
    collaborators: opts.collaborators ?? testSessionCollaborators(opts.db as HubDatabase, opts.events, operations, opts.artifactHelpers, opts.notificationHelpers),
    ...sessionIoPorts(opts.events.directory()),
    ...(opts.pathExists ? { pathExists: opts.pathExists } : {}),
    ...(opts.createId ? { createId: opts.createId } : {}),
    ...(opts.purgeSessionFiles ? { purgeSessionFiles: opts.purgeSessionFiles } : {}),
    ...(opts.tokens ? { tokens: opts.tokens } : {}),
    ...(opts.usageSnapshots ? { usageSnapshots: opts.usageSnapshots } : {}),
    ...(opts.readNativeIdFromWorkerLog
      ? { readNativeIdFromWorkerLog: opts.readNativeIdFromWorkerLog }
      : {}),
    ...(opts.terminateSessionProcesses
      ? { terminateSessionProcesses: opts.terminateSessionProcesses }
      : {}),
  });
}

// T106.9: Observability ist umgezogen — Tests beziehen die gebundene Funktion über diese
// Test-Hilfe (D3), exakt wie die Collaborators oben.
export { buildSessionSummary } from "../../src/features/observability/domain/digest.ts";
import { hubApprovals } from "./approvals-hub.ts";

// T106.56: die echten notifications-Verfahren der Hub-Flaeche — fuer Kern-Tests, die Meldungstexte
// pruefen (Muster buildSessionSummary aus T106.9). Standard bleibt das Doppel
// (notifications-double.ts); hier werden die echten nur nachgereicht, wo Text prueft wird.
import * as hubNotifications from "../../src/features/notifications/application/api.ts";
import { createSqliteCheckoutLeases, createSqliteManifestApprovals, createSqliteServiceRows, createSqliteWorkspaceJournal } from "../../src/features/workspace/infrastructure/sqlite-workspace-stores.ts";

export const realNotificationHelpers = {
  notificationFor: hubNotifications.notificationFor,
  notificationHorizonCutoff: hubNotifications.notificationHorizonCutoff,
  parseNotificationAction: hubNotifications.parseNotificationAction,
  parseNotificationParams: hubNotifications.parseNotificationParams,
  projectName: hubNotifications.projectName,
};
