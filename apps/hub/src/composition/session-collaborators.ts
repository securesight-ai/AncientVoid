/**
 * EPIC-P106 T106.4 — Composition-Bindung: was sessions von anderen core-Modulen braucht
 * (ADR-0146, Kai: Interfaces mit Dependency Injection). Hier und nur hier bekommen die
 * Interfaces aus `sessions/application/ports.ts` ihre Implementierungen. Tests und
 * Messskripte nutzen dieselbe Bindung (apps/hub/test/support/session-manager.ts).
 */
import { refuseSpec, refuseSteer } from "@ancientvoid/contracts";
import { type HubDatabase } from "./db.ts";
import type {
  EventLog,
  OperationsJournal,
  SessionCollaborators,
} from "../features/sessions/application/ports.ts";
import {
  canonicalCheckout,
  CheckoutUnusableError,
  checkoutState,
  classifyFetchError,
  CheckoutLeaseStore,
  fetchMainBranch,
  foldWorkspaceState,
  gateManifest,
  MainSyncEngine,
  ManifestApprovalStore,
  originRemoteUrl,
  resolveMainBranch,
  resolveManifest,
  ServiceSupervisor,
  WorkspaceRuntime,
} from "../features/workspace/index.ts";
import { createDiscoveryFeature, defaultDiscoveryIo } from "../features/discovery/index.ts";
import { wireNotifications } from "./notifications.ts";
import { defaultWorkspaceIo } from "./workspace.ts";
import { accessForSessions } from "./access.ts";
import { wireRuns } from "./runs.ts";

import { namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../features/artifacts/infrastructure/collect.ts";
import { resolveSkillChain, withSkillChain } from "../features/skills/infrastructure/skill-chain.ts";
import { createSqliteCheckoutLeases, createSqliteManifestApprovals, createSqliteServiceRows, createSqliteWorkspaceJournal } from "../features/workspace/index.ts";

/**
 * EPIC-P106 T106.4 Teil 3b (Weg B1): was die Bindung fertig braucht.
 * `operations` ist **dieselbe** `OperationStore`-Instanz, die auch knowledge und
 * scan bekommen — ihr Gedächtnis (unredacted-Argumente, Einmal-Garantie) darf
 * nicht zweimal existieren.
 */
export interface SessionCollaboratorBindings {

  db: HubDatabase;
  /** T106.63: EventStore erfüllt EventLog; Klasse bleibt bis T106.65 in core/platform. */
  events: EventLog;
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
    discovery: createDiscoveryFeature({ claudeCommand: "claude", io: defaultDiscoveryIo() }).api,
    skills: { resolveSkillChain, withSkillChain },
    notifications: { ...wireNotifications() },
    artifacts: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
    harness: { refuseSteer, refuseSpec },
    access: accessForSessions,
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
  const io = defaultWorkspaceIo();
  const services = new ServiceSupervisor(createSqliteServiceRows(bind.db), bind.events, bind.events.directory(), io);
  const manifestApprovals = new ManifestApprovalStore(createSqliteManifestApprovals(bind.db));
  return {
    runtime: new WorkspaceRuntime(createSqliteWorkspaceJournal(bind.db), bind.events, services, io),
    services,
    manifestApprovals,
    checkoutLeases: new CheckoutLeaseStore(createSqliteCheckoutLeases(bind.db)),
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

function createRunCollaborators(db: SessionCollaboratorBindings["db"]) {
  const runs = wireRuns(db);
  return {
    turnMetrics: () => runs.turnMetrics,
    deriveTurnMetrics: runs.deriveTurnMetrics,
    readEvaluation: runs.readEvaluation,
    measureEvaluationPhase: runs.measureEvaluationPhase,
  };
}
