/**
 * P101 T101.13 — Kopie aus features/overview/queue (kein Feature→Feature-Import).
 * Entscheidbar auf der Karte: genau eine offene Werkzeug-/Hub-Freigabe ohne Begründungspflicht und
 * ohne Passkey. Rückfragen, destruktive Freigaben und Freigaben mit Begründung behalten ihren
 * Weg über die Session.
 */
export function decidableOnCard(req: {
  status: string;
  class: string;
  reasonRequired: boolean;
  tool?: { questions?: unknown } | null;
}): boolean {
  return req.status === "pending" && req.class !== "destructive" && !req.reasonRequired && !req.tool?.questions;
}
