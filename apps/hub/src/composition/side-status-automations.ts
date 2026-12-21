import type { AutomationInfo, SideStatusAutomation } from "@ancientvoid/contracts";

/**
 * EPIC-P100 T100.3: Automationen mit klarem Bezug zu einer Session. Bezug = die Session hat den letzten Lauf gestartet
 * (`session`) oder das Ziel liegt in ihrem Projekt (`project`); ohne Bezug erscheint nichts (PM100-5).
 * Aktiv = Lauf offen (claimed/dispatched) oder nächster Termin einer aktivierten Definition.
 */
export function sideAutomationsFor(list: () => AutomationInfo[]): (session: { id: string; project: string }) => SideStatusAutomation[] {
  return (session) =>
    list().flatMap((info): SideStatusAutomation[] => {
      const { definition, nextOccurrences, lastOccurrence } = info;
      const target = definition.target as { project?: string };
      const own = lastOccurrence?.sessionId === session.id;
      const scope = own ? "session" : target.project !== undefined && target.project === session.project ? "project" : null;
      if (scope === null) return [];
      const running = lastOccurrence?.state === "claimed" || lastOccurrence?.state === "dispatched";
      return [{ id: definition.id, name: definition.label, nextRunAt: definition.enabled ? (nextOccurrences[0]?.utc ?? null) : null, running: running && own, scope }];
    });
}
