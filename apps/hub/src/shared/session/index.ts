/** EPIC-P101 T101.21 / EPIC-P112 M3 — Backend shared/session (E2). */
export type { SessionContext } from "./context.ts";
export type { SessionAuth } from "./session-auth.ts";
export type { AuthOptions } from "./auth.ts";
export {
  authHook,
  callerLabelOf,
  extractToken,
  isWorkspaceProxyTicketRequest,
} from "./auth.ts";
export { StreamTickets } from "./stream-tickets.ts";
export { hashToken } from "./token-hash.ts";
export {
  sessionAuthFrom,
  sessionContextFrom,
} from "./from-source.ts";
export type { SessionAuthSource, SessionContextSource } from "./from-source.ts";
