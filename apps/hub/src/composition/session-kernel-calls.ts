/**
 * EPIC-P112 T112.128 — die Rückgriffe der Use Cases auf den Kern. Der Kern entsteht aus genau diesen Use
 * Cases, darum wird er erst beim Aufruf gelesen: ein Zugriff während des Aufbaus scheitert sofort und laut.
 */
import type { SessionRuntime } from "../features/sessions/application/session-runtime.ts";

export type SessionKernelCalls = Pick<
  SessionRuntime,
  | "get" | "list" | "require" | "workdirOf" | "openStopped" | "persist" | "setStatus" | "makeContext"
  | "emitSystem" | "emitEvents" | "appendCold" | "emitMainSyncBaseEvent" | "emitPrompt" | "withAttachments"
  | "withAccessHint" | "secretHold" | "sessionOrigin" | "create" | "stop" | "archive" | "parkFor"
>;

export function sessionKernelCalls(rt: () => SessionRuntime): SessionKernelCalls {
  return {
    get: (id) => rt().get(id),
    list: () => rt().list(),
    require: (id) => rt().require(id),
    workdirOf: (id) => rt().workdirOf(id),
    openStopped: (id) => rt().openStopped(id),
    persist: (record) => rt().persist(record),
    setStatus: (session, status) => rt().setStatus(session, status),
    makeContext: (session) => rt().makeContext(session),
    emitSystem: (session, kind, payload, summary) => rt().emitSystem(session, kind, payload, summary),
    emitEvents: (session, events) => rt().emitEvents(session, events),
    appendCold: (record, kind, payload, summary) => rt().appendCold(record, kind, payload, summary),
    emitMainSyncBaseEvent: (session, base) => rt().emitMainSyncBaseEvent(session, base),
    emitPrompt: (session, text, actor, attachments) => rt().emitPrompt(session, text, actor, attachments),
    withAttachments: (session, input) => rt().withAttachments(session, input),
    withAccessHint: (session, typed, delivered) => rt().withAccessHint(session, typed, delivered),
    secretHold: (input) => rt().secretHold(input),
    sessionOrigin: (record) => rt().sessionOrigin(record),
    create: (spec, actor, options) => rt().create(spec, actor, options),
    stop: (id, actor) => rt().stop(id, actor),
    archive: (id, archived, actor) => rt().archive(id, archived, actor),
    parkFor: (session, reason, actor) => rt().parkFor(session, reason, actor),
  };
}
