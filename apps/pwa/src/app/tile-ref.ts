import { remoteHost } from "../shared/session/host.ts";
import { loadFilter } from "../features/session/infrastructure/event-filter.ts";
import type { TileRef } from "./workspace/tiles.ts";

/** Eine Sitzungs-Kachel ohne Inhalt beginnt im Verlauf — oder im Chat, wenn der
 * Sitzungsfilter auf „lesen“ steht (geräte-lokal). */
export function defaultSessionRef(ref: TileRef): TileRef {
  return ref.content ? ref : { ...ref, content: { kind: "session", tab: loadFilter() === "lesen" ? "chat" : "verlauf" } };
}

/** Bewusst nur Id und Host statt `SessionRecord`: neue Dateien unter app/ importieren
 * `shared/api.ts` nicht (Grenzregel `shared-nur-ausnahmeliste`, EPIC-P112). */
export function tileRefOf(session: { id: string; hostId?: string }): TileRef {
  const host = remoteHost(session.hostId);
  return defaultSessionRef(host ? { sessionId: session.id, hostId: host } : { sessionId: session.id });
}
