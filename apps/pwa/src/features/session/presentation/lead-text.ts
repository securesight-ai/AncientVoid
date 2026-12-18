import type { LeadView } from "../domain/lead.ts";
import { tSession } from "../i18n.ts";

/** EPIC-P117 T117.15: der Satz zur Führung im Kopf der Session (ADR-0155 §4: führt, wechselt, abgegeben, „Status unklar“). */
export function leadText(lead: LeadView, targetMissing: boolean): string {
  if (lead.unreadable > 0 || targetMissing) return tSession("session.lead_unclear");
  switch (lead.state) {
    case "leading":
      return tSession("session.lead_leading");
    case "moving":
      return tSession("session.lead_moving");
    case "locked":
      return tSession("session.lead_locked");
    case "moved":
      return tSession("session.lead_moved_to");
    default:
      return tSession("session.lead_unclear");
  }
}

/** Warum diese Session am Composer keine Prompts annimmt — null, wenn sie führt. */
export function leadNote(lead: LeadView, targetMissing: boolean): string | null {
  if (lead.unreadable > 0 || targetMissing) return tSession("session.lead_note_unclear");
  switch (lead.state) {
    case "leading":
      return null;
    case "moving":
      return tSession("session.lead_note_moving");
    case "locked":
      return tSession("session.lead_note_locked");
    case "moved":
      return tSession("session.lead_note_moved");
    default:
      return tSession("session.lead_note_unclear");
  }
}
