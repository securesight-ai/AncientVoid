import type { OverviewApproval, OverviewDisplay, OverviewSession } from "./ports.ts";
import { compareByActivity } from "./session-list.ts";

/**
 * EPIC-P43 T43.3: der Start als Warteschlange. Die Gruppe einer Session folgt ihrem Anzeigezustand
 * (Port `display`, Regel bei session), nicht mehr der Zeit seit der letzten Aktivität.
 */
export type Section = "braucht" | "aktiv" | "pins" | "chat" | "fertig" | "zuletzt";

export const SECTION_ORDER: readonly Section[] = ["braucht", "aktiv", "pins", "chat", "fertig", "zuletzt"];
export const SECTION_TITLE: Record<Section, string> = {
  braucht: "Du bist dran",
  aktiv: "Arbeitet",
  pins: "Angeheftet",
  chat: "Chat",
  fertig: "Fertig",
  zuletzt: "Ruhig",
};

export function sectionOf(
  display: OverviewDisplay,
  s: Pick<OverviewSession, "status" | "pinned" | "doneAt" | "project">,
  unseen = false,
  chatProject: string | null = null,
): Section {
  // Eine Unterhaltung der Chat-Flaeche erhaelt ihre eigene Gruppe und zaehlt in keiner anderen mit.
  if (chatProject !== null && chatProject !== "" && s.project === chatProject) return "chat";
  const state = display.state({ status: s.status, unseen });
  if (display.needsYou(state)) return "braucht";
  if (state === "working") return "aktiv";
  return s.pinned ? "pins" : s.doneAt ? "fertig" : "zuletzt";
}

export function compareQueue(deadline: (s: OverviewSession) => string | null): (a: OverviewSession, b: OverviewSession) => number {
  return (a, b) => {
    const da = deadline(a);
    const db = deadline(b);
    if (da !== null || db !== null) {
      if (da === null) return 1;
      if (db === null) return -1;
      if (da !== db) return da < db ? -1 : 1;
    }
    return -compareByActivity(a, b);
  };
}

export function decidableOnCard(req: OverviewApproval): boolean {
  return req.status === "pending" && req.class !== "destructive" && !req.reasonRequired && !req.tool?.questions;
}

export function pendingFor(approvals: readonly OverviewApproval[], sessionId: string): OverviewApproval | null {
  const mine = approvals.filter((a) => a.sessionId === sessionId && a.status === "pending");
  if (mine.length === 0) return null;
  return mine.reduce((first, a) => (a.timeoutAt < first.timeoutAt ? a : first));
}

export function quietOpen(choice: boolean | null, counts: Record<"braucht" | "aktiv" | "pins", number>, searching: boolean): boolean {
  if (searching) return true;
  if (choice !== null) return choice;
  return counts.braucht + counts.aktiv + counts.pins === 0;
}
