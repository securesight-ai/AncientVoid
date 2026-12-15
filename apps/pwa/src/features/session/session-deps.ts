/**
 * Local facade over shared/* so application/presentation import once (arch baseline).
 * T112.104: shared/api.ts, ws.ts, media.ts, seen.ts und api-context.ts sind aufgelöst; die Fassade
 * zeigt auf die Eigentümer (Session-Ordner, allowlistetes shared/session), `hostApi` führt sie nicht
 * mehr (app/api.ts). Die Fassade selbst löst T112.102g auf.
 */
export { getToken } from "../../shared/session/token.ts";
export { newInputId, steerRejectText } from "../../shared/session/device.ts";
export { remoteHost } from "../../shared/session/host.ts";
export type {
  SessionRecord,
  RunEstimate,
  SessionTokenTotals,
  MainSyncCheckDto,
  SessionDraft,
  PcState,
  QueuedPrompt,
  MainSyncApplyDto,
  AttachmentRecord,
} from "./domain/session-dto.ts";
export type {
  SessionDiffResult,
  SessionDiffFile,
  DiffCommit,
  DiffHunk,
  ReviewNoteStatus,
  ReviewNoteView,
} from "./domain/diff-dto.ts";
export type { HarnessFeatures, ApprovalRequest, AdapterInfo, AdapterUsage } from "./domain/hub-dto.ts";
/** Übergang bis T112.102g: der Name meint die Session-HTTP, nicht mehr das alte HubApi. */
export type { SessionAwareApi as HubApi } from "./application/ports.ts";
export { connectTail, type NormalizedEvent, type TailConnection } from "../../shared/session/ws.ts";
export { takeHandOver } from "./infrastructure/hand-over.ts";
export { getSeen, markSeen, seenKey } from "./infrastructure/seen.ts";
export { ApiContext, useApi } from "./application/api-context.ts";
export { t } from "../../shared/i18n/index.ts";
export { fmtDateTime } from "../../shared/i18n/format.ts";
export { dayLabel, needsDaySeparator } from "../../shared/i18n/day-label.ts";
