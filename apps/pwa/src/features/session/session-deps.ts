/** Local facade over shared/* so application/presentation import once (arch baseline). */
export {
  remoteHost,
  hostApi,
  getToken,
  newInputId,
  steerRejectText,
  type SessionRecord,
  type AdapterUsage,
  type SessionDiffResult,
  type AttachmentRecord,
  type HarnessFeatures,
  type RunEstimate,
  type SessionTokenTotals,
  type MainSyncCheckDto,
  type SessionDraft,
  type HubApi,
  type ApprovalRequest,
  type AdapterInfo,
  type FleetHost,
  type PcState,
  type ReviewNoteStatus,
  type QueuedPrompt,
  type MainSyncApplyDto,
  type SessionDiffFile,
  type DiffCommit,
  type DiffHunk,
  type ReviewNoteView,
} from "../../shared/api.ts";
export {
  connectTail,
  type NormalizedEvent,
  type TailConnection,
} from "../../shared/ws.ts";
export { takeHandOver } from "../../shared/media.ts";
export { getSeen, markSeen, seenKey } from "../../shared/seen.ts";
export { ApiContext, useApi } from "../../shared/api-context.ts";
export { projectName, projectTail } from "../../shared/project-name.ts";
export { StatusDot } from "../../shared/StatusDot.tsx";
export { TabIcon, type TabIconName } from "../../shared/TabIcon.tsx";
export { t } from "../../shared/i18n/index.ts";
export { fmtDateTime } from "../../shared/i18n/format.ts";
export { dayLabel, needsDaySeparator } from "../../shared/i18n/day-label.ts";
