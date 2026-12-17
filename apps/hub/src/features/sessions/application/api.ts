/**
 * EPIC-P112 T112.52 — öffentliche Sessions-API als Objekt (kein extends).
 */
export {
  createSessionsService,
  type SessionsService as SessionsApi,
} from "./sessions-service.ts";
export { INTERNAL_LEAD_MOVE } from "./handover-lead.ts";
