/**
 * EPIC-P106 T106.4 — Composition-Bindung: was sessions von anderen core-Modulen braucht
 * (ADR-0146, Kai: Interfaces mit Dependency Injection). Hier und nur hier bekommen die
 * Interfaces aus `sessions/application/ports.ts` ihre Implementierungen. Tests und
 * Messskripte nutzen dieselbe Bindung (packages/core/test/support/session-manager.ts).
 */
import {
  canonicalCheckout,
  CheckoutUnusableError,
  checkoutState,
  classifyFetchError,
  AccessNotices,
  accessHint,
  CheckoutLeaseStore,
  fetchMainBranch,
  foldWorkspaceState,
  gateManifest,
  dedupeDiscovered,
  defaultOpencodeDataDir,
  filterDiscovered,

  MainSyncEngine,
  ManifestApprovalStore,
  originRemoteUrl,
  pageDiscovered,


  readOpenCodeMirrorDelta,
  refuseSpec,
  refuseSteer,
  resolveMainBranch,
  resolveManifest,
  secretHold,
  ServiceSupervisor,
  WorkspaceRuntime,
  type EventStore,
  type HubDatabase,
  type OperationsJournal,
  type SessionCollaborators,
} from "@ancientvoid/core";
import { wireNotifications } from "./notifications.ts";
import { wireRuns } from "./runs.ts";
import type { RunsApi } from "../features/runs/index.ts";

import { namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../features/artifacts/infrastructure/collect.ts";
import { resolveSkillChain, withSkillChain } from "../features/skills/infrastructure/skill-chain.ts";

/**
 * EPIC-P106 T106.4 Teil 3b (Weg B1): was die Bindung fertig braucht.
 * `operations` ist **dieselbe** `OperationStore`-Instanz, die auch knowledge und
 * scan bekommen — ihr Gedächtnis (unredacted-Argumente, Einmal-Garantie) darf
 * nicht zweimal existieren.
 */
export interface SessionCollaboratorBindings {

  db: HubDatabase;
  events: EventStore;
  operations: OperationsJournal;
}

/** Composition Root: bindet die Interfaces von sessions an discovery, skills, notifications, artifacts, harness, approvals und workspace. */
export function createSessionCollaborators(bind: SessionCollaboratorBindings): SessionCollaborators {
  // Fail loud (BUG-0361): Messskripte (.mjs) umgehen den Typecheck. Ohne diese Prüfung erscheint
  // der Fehler erst tief im Workspace-Code ("bind.events.directory is not a function").
  if (!bind || !bind.db || !bind.events || !bind.operations) {
    throw new Error(
      "createSessionCollaborators braucht die Bindung { db, events, operations } — " +
        "operations ist die eine OperationStore des Laufes (EPIC-P106 T106.4, Weg B1)",
    );
  }
  return {
    discovery: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta },
    skills: { resolveSkillChain, withSkillChain },
    notifications: { ...wireNotifications() },
    artifacts: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
    harness: { refuseSteer, refuseSpec },
    access: { secretHold, accessHint, notices: (options) => new AccessNotices(options) },
    runs: createRunCollaborators(bind.db),
    approvals: { operations: bind.operations },
    workspace: createWorkspaceCollaborators(bind),
  };
}

/**
 * EPIC-P106 T106.4 Teil 3b (B1): die Workspace-Objekte entstehen **hier** — einmal
 * pro Hub, nicht in sessions. `services` und `runtime` teilen dieselbe Supervisor-
 * Instanz, `gateManifest` dieselbe Freigabe-Ablage wie `manifestApprovals`; wer eine
 * zweite Instanz baute, verlöre Lease-Generation, Setup-Journal oder Freigabe-Historie.
 */
function createWorkspaceCollaborators(bind: SessionCollaboratorBindings): SessionCollaborators["workspace"] {
  const services = new ServiceSupervisor(bind.db, bind.events, bind.events.directory());
  const manifestApprovals = new ManifestApprovalStore(bind.db);
  return {
    runtime: new WorkspaceRuntime(bind.db, bind.events, services),
    services,
    manifestApprovals,
    checkoutLeases: new CheckoutLeaseStore(bind.db),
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

function createRunCollaborators(db: SessionCollaboratorBindings["db"]) {
  const runs = wireRuns(db);
  return {
    turnMetrics: () => runs.turnMetrics,
    deriveTurnMetrics: runs.deriveTurnMetrics,
    readEvaluation: runs.readEvaluation,
    measureEvaluationPhase: runs.measureEvaluationPhase,
  };
}
