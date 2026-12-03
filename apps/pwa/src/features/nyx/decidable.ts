/**
 * P101 T101.13 — Kopie aus features/overview/queue (kein Feature→Feature-Import).
 */
import type { ApprovalRequest } from "../../shared/api.ts";

/**
 * Entscheidbar auf der Karte: genau eine offene Werkzeug-/Hub-Freigabe ohne Begründungspflicht und
 * ohne Passkey. Rückfragen, destruktive Freigaben und Freigaben mit Begründung behalten ihren
 * Weg über die Session.
 */
export function decidableOnCard(req: ApprovalRequest): boolean {
  return req.status === "pending" && req.class !== "destructive" && !req.reasonRequired && !req.tool?.questions;
}
