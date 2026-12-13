import { displayState, needsYou } from "../domain/display-state.ts";
import type { OverviewApproval, OverviewSession } from "./ports.ts";
import { compareByActivity } from "./session-list.ts";

/**
 * EPIC-P43 T43.3: der Start als Warteschlange. Die Gruppe einer Session folgt ihrem Anzeigezustand
 * (domain/display-state.ts), nicht mehr der Zeit seit der letzten Aktivität.
 */
export type Section = "braucht" | "aktiv" | "pins" | "zuletzt";

export const SECTION_ORDER: readonly Section[] = ["braucht", "aktiv", "pins", "zuletzt"];
export const SECTION_TITLE: Record<Section, string> = { braucht: "Du bist dran", aktiv: "Arbeitet", pins: "Angeheftet", zuletzt: "Ruhig" };

export function sectionOf(s: Pick<OverviewSession, "status" | "pinned">, unseen = false): Section {
  const state = displayState({ status: s.status, unseen });
  if (needsYou(state)) return "braucht";
  if (state === "working") return "aktiv";
  return s.pinned ? "pins" : "zuletzt";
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

export function quietOpen(choice: boolean | null, counts: Record<Section, number>, searching: boolean): boolean {
  if (searching) return true;
  if (choice !== null) return choice;
  return counts.braucht + counts.aktiv + counts.pins === 0;
}
