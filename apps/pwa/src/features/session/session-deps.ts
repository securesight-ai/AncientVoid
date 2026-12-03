/** Local facade over shared/* so application/presentation import once (arch baseline). */
export {
  hostApi,
  remoteHost,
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
} from "../../shared/api.ts";
export type { SessionClient, TailCache, SessionAwareApi } from "./application/ports.ts";
export {
  connectTail,
  type NormalizedEvent,
  type TailConnection,
} from "../../shared/ws.ts";
export { copyIntoShelf } from "../../shared/clipboard-copy.ts";
export { takeHandOver } from "../../shared/media.ts";
export {
  sourcesBlock,
  sourcesOf,
  consumeSources,
  subscribeSourceJump,
  type SourceRef,
} from "../../shared/sources.ts";
export {
  getHere,
  registerField,
  setHere,
  touchField,
} from "../../shared/command-context.ts";
export { getSeen, markSeen, seenKey } from "../../shared/seen.ts";
export { registerShortcut } from "../../shared/shortcuts/registry.ts";
export { ApiContext } from "../../shared/api-context.ts";
export { openLayer } from "../../shared/layers.ts";
export { projectName } from "../../shared/project-name.ts";
export { StatusDot } from "../../shared/StatusDot.tsx";
export { TabIcon, type TabIconName } from "../../shared/TabIcon.tsx";
export { t } from "../../shared/i18n/index.ts";
export { fmtDateTime } from "../../shared/i18n/format.ts";
export { dayLabel, needsDaySeparator } from "../../shared/i18n/day-label.ts";
