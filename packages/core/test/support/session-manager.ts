/**
 * EPIC-P106 T106.4 (Kai, Weg A): Tests bauen den SessionManager hierüber statt mit
 * `new SessionManager(...)`. Die Funktionen anderer core-Module bindet diese Test-Hilfe
 * selbst an die echten Implementierungen — wie `apps/hub/src/composition/session-collaborators.ts`
 * im Hub (Tests dürfen composition/ nicht importieren, D3). Vollständig hält beide Bindungen
 * das gemeinsame Interface `SessionCollaborators`. Ein Test kann `collaborators` überschreiben,
 * um eine Abhängigkeit gezielt zu ersetzen.
 */
import { deriveTurnMetrics } from "../../../../apps/hub/src/features/runs/application/derive.ts";
import { refuseSpec, refuseSteer } from "@ancientvoid/contracts";
import { dedupeDiscovered, filterDiscovered, pageDiscovered } from "../../../../apps/hub/src/features/discovery/domain/dedupe.ts";
import { defaultOpencodeDataDir, readOpenCodeMirrorDelta } from "../../../../apps/hub/src/features/discovery/application/opencode-mirror.ts";
import { measureEvaluationPhase, readEvaluation } from "../../../../apps/hub/src/features/runs/application/evaluation.ts";
import { TurnMetricStore } from "../../../../apps/hub/src/features/runs/application/turn-metric-store.ts";
import { AccessNotices } from "../../../../apps/hub/src/features/access/application/access-notices.ts";
import { accessHint } from "../../../../apps/hub/src/features/access/domain/access-hint.ts";
import { secretHold } from "../../../../apps/hub/src/features/access/domain/secret-hold.ts";
import type { HubDatabase } from "../../../../apps/hub/src/composition/db.ts";
import { SessionsService as SessionManager } from "../../../../apps/hub/src/features/sessions/application/sessions-service.ts";
import type {
  EventLog,
  OperationsJournal,
  SessionCollaborators,
} from "../../../../apps/hub/src/features/sessions/application/ports.ts";
import type { SessionsOptions as SessionManagerOptions } from "../../../../apps/hub/src/features/sessions/application/sessions-options.ts";
import { SqliteSessionRepository } from "../../../../apps/hub/src/features/sessions/infrastructure/sqlite-session-repository.ts";
import { createSessionQueue } from "../../../../apps/hub/src/features/sessions/infrastructure/sqlite-session-queue.ts";
import { redactEvent } from "../../../../apps/hub/src/features/sessions/infrastructure/eventstore.ts";
import { foldWorkspaceState } from "../../../../apps/hub/src/features/workspace/domain/fold-workspace-state.ts";
import { gateManifest } from "../../../../apps/hub/src/features/workspace/domain/gate-manifest.ts";
import {
  canonicalCheckout,
  CheckoutUnusableError,
  checkoutState,
  CheckoutLeaseStore,
} from "../../../../apps/hub/src/features/workspace/application/checkout.ts";
import { classifyFetchError, fetchMainBranch, originRemoteUrl, resolveMainBranch } from "../../../../apps/hub/src/features/workspace/application/main-sync-git.ts";
import { MainSyncEngine } from "../../../../apps/hub/src/features/workspace/application/main-sync-engine.ts";
import { ManifestApprovalStore } from "../../../../apps/hub/src/features/workspace/application/manifest-approval.ts";
import { resolveManifest } from "../../../../apps/hub/src/features/workspace/application/manifest-resolver.ts";
import { ServiceSupervisor } from "../../../../apps/hub/src/features/workspace/application/workspace-services.ts";
import { WorkspaceRuntime } from "../../../../apps/hub/src/features/workspace/application/workspace-runtime.ts";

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
  const services = new ServiceSupervisor(db, events, events.directory());
  const manifestApprovals = new ManifestApprovalStore(db);
  return {
    runtime: new WorkspaceRuntime(db, events, services),
    services,
    manifestApprovals,
    checkoutLeases: new CheckoutLeaseStore(db),
    mainSyncEngine: () => new MainSyncEngine(),
    resolveManifest,
    gateManifest: (resolved, project, baseSha) => gateManifest(resolved, project, baseSha, manifestApprovals),
    foldWorkspaceState,
    canonicalCheckout,
    isUnusableCheckout: (err: unknown) => err instanceof CheckoutUnusableError,
    checkoutState,
    resolveMainBranch,
    fetchMainBranch,
    classifyFetchError,
    originRemoteUrl,
  };
}

import { resolveSkillChain, withSkillChain } from "./skill-chain-double.ts";

export function testSessionCollaborators(
  db: HubDatabase,
  events: EventLog,
  operations: OperationsJournal,
  artifactHelpers?: Partial<SessionCollaborators["artifacts"]>,
  notificationHelpers?: Partial<SessionCollaborators["notifications"]>,
): SessionCollaborators {
  return {
    discovery: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta },
    // EPIC-P106 T106.25: die echten Helfer wohnen im Feature skills (apps/hub), das core nicht
    // importieren darf — hier steht das Doppel (siehe skill-chain-double.ts).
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

export type TestSessionManagerOptions = Omit<SessionManagerOptions, "collaborators" | "db"> & {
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
  return new SessionManager({
    ...opts,
    // T106.63/64: Infra nur aus composition/Tests — Default wie wireSessions.
    repo: opts.repo ?? new SqliteSessionRepository(opts.db),
    queue: opts.queue ?? createSessionQueue(opts.db),
    redactEvent: opts.redactEvent ?? redactEvent,
    collaborators: opts.collaborators ?? testSessionCollaborators(opts.db as HubDatabase, opts.events, operations, opts.artifactHelpers, opts.notificationHelpers),
  });
}

// T106.9: Observability ist umgezogen — Tests beziehen die gebundene Funktion über diese
// Test-Hilfe (D3), exakt wie die Collaborators oben.
export { buildSessionSummary } from "../../../../apps/hub/src/features/observability/domain/digest.ts";
import { hubApprovals } from "./approvals-hub.ts";

// T106.56: die echten notifications-Verfahren der Hub-Flaeche — fuer Kern-Tests, die Meldungstexte
// pruefen (Muster buildSessionSummary aus T106.9). Standard bleibt das Doppel
// (notifications-double.ts); hier werden die echten nur nachgereicht, wo Text prueft wird.
import * as hubNotifications from "../../../../apps/hub/src/features/notifications/application/api.ts";

export const realNotificationHelpers = {
  notificationFor: hubNotifications.notificationFor,
  notificationHorizonCutoff: hubNotifications.notificationHorizonCutoff,
  parseNotificationAction: hubNotifications.parseNotificationAction,
  parseNotificationParams: hubNotifications.parseNotificationParams,
  projectName: hubNotifications.projectName,
};
