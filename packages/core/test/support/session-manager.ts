/**
 * EPIC-P106 T106.4 (Kai, Weg A): Tests bauen den SessionManager hierüber statt mit
 * `new SessionManager(...)`. Die Funktionen anderer core-Module bindet diese Test-Hilfe
 * selbst an die echten Implementierungen — wie `apps/hub/src/composition/session-collaborators.ts`
 * im Hub (Tests dürfen composition/ nicht importieren, D3). Vollständig hält beide Bindungen
 * das gemeinsame Interface `SessionCollaborators`. Ein Test kann `collaborators` überschreiben,
 * um eine Abhängigkeit gezielt zu ersetzen.
 */
import {
  SessionManager,
  AccessNotices,
  accessHint,
  dedupeDiscovered,
  defaultOpencodeDataDir,
  deriveTurnMetrics,
  filterDiscovered,
  namedPathsOfText,
  notificationFor,
  notificationHorizonCutoff,
  measureEvaluationPhase,
  pageDiscovered,
  parseNotificationAction,
  parseNotificationParams,
  projectName,
  readOpenCodeMirrorDelta,
  readEvaluation,
  refuseSpec,
  refuseSteer,
  relativeHint,
  resolveSkillChain,
  secretHold,
  TurnMetricStore,
  withSkillChain,
  writtenPathsOfToolUse,
  type SessionCollaborators,
  type SessionManagerOptions,
} from "../../src/index.ts";

function testSessionCollaborators(): SessionCollaborators {
  return {
    discovery: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta },
    skills: { resolveSkillChain, withSkillChain },
    notifications: { notificationHorizonCutoff, notificationFor, projectName, parseNotificationAction, parseNotificationParams },
    artifacts: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
    harness: { refuseSteer, refuseSpec },
    access: { secretHold, accessHint, notices: (options) => new AccessNotices(options) },
    runs: { turnMetrics: (db) => new TurnMetricStore(db), deriveTurnMetrics, readEvaluation, measureEvaluationPhase },
  };
}

export type TestSessionManagerOptions = Omit<SessionManagerOptions, "collaborators"> & {
  collaborators?: SessionManagerOptions["collaborators"];
};

export function createSessionManager(opts: TestSessionManagerOptions): SessionManager {
  return new SessionManager({ ...opts, collaborators: opts.collaborators ?? testSessionCollaborators() });
}
