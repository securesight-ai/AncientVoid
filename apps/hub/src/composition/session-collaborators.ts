/**
 * EPIC-P106 T106.4 — Composition-Bindung: was sessions von anderen core-Modulen braucht
 * (ADR-0146, Kai: Interfaces mit Dependency Injection). Hier und nur hier bekommen die
 * Interfaces aus `sessions/application/ports.ts` ihre Implementierungen. Tests und
 * Messskripte nutzen dieselbe Bindung (packages/core/test/support/session-manager.ts).
 */
import {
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
} from "@ancientvoid/core";

/** Composition Root: bindet die Interfaces von sessions an discovery, skills, notifications, artifacts und harness. */
export function createSessionCollaborators(): SessionCollaborators {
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
