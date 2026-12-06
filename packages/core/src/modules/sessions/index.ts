/** Public API of this module (ADR-0020). Other modules import only from here. */
export {
  SessionsService,
  SessionsService as SessionManager,
  type AdapterUsageSnapshot,
  type SessionManagerObservability,
  type SessionManagerOptions,
} from "./session-manager-lifecycle.ts";
export type {
  AccessHinweise,
  AdapterPort,
  ApprovalGate,
  GeheimnisGehalten,
  SessionCollaborators,
  Clock,
  EventLog,
  Notifier,
  SessionRepository,
  TurnMesswerte,
  TurnZusammenfassung,
  WorkerPort,
  Workplace,
} from "./application/ports.ts";
export { SqliteSessionRepository } from "./infrastructure/sqlite-session-repository.ts";
export { sessionTitle } from "./session-state.ts";
export {
  buildHandoverPrompt,
  redactSecrets,
  HANDOVER_PROMPT_MAX,
  type HandoverContext,
} from "./domain/handover.ts";
export { DraftStore, type SaveDraftResult } from "./drafts.ts";
export { describeToolInput, type ToolGate } from "./tool-permissions.ts";
export { createTokenTally, tokenTotalsOf, type SessionTokenTotals, type TokenTally } from "./token-totals.ts";
