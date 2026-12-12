/**
 * EPIC-P112 T112.52 — öffentliche Sessions-API als Objekt (kein extends).
 */
export {
  createSessionsService,
  SessionsService,
  type SessionsService as SessionsApi,
} from "./sessions-service.ts";
