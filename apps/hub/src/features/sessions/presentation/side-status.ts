import { deriveSideStatus, type SideStatus, type SideStatusAutomation, type SessionRecord } from "@ancientvoid/contracts";
import type { SessionsApi } from "../application/api.ts";

/** Wo der Hub die Automationen mit Bezug zur Session/zum Projekt herholt (Composition bindet; Features importieren einander nicht). */
export type SideAutomationsLookup = (session: Pick<SessionRecord, "id" | "project">) => SideStatusAutomation[];

/**
 * EPIC-P100 T100.3 / ADR-0157: der Nebenstatus einer Session — bei jeder Lesung frisch aus Register, Kind-Sessions
 * und Automationen abgeleitet, nie gespeichert (K7: nach einem Neustart faltet das JSONL das Register wieder auf).
 * EPIC-P123 T123.7 / ADR-0161: dazu die beendeten Läufe des Registers (höchstens fünf, K5) und die Herkunft jeder Geschichte.
 */
export function sideStatusOf(api: SessionsApi, session: SessionRecord, automations: SideAutomationsLookup | undefined, children: readonly SessionRecord[]): SideStatus {
  return deriveSideStatus({
    now: Date.now(),
    activities: api.openActivities(session.id),
    ended: api.endedActivities(session.id),
    children: children.filter((c) => c.parentSessionId === session.id).map((c) => ({ id: c.id, title: c.title ?? "", status: c.status, startedAt: c.createdAt })),
    automations: automations ? automations(session) : [],
  });
}
