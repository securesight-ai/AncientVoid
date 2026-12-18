import { z } from "zod";

/**
 * EPIC-P117 T117.7 / ADR-0155 §4: die Führung einer Session in einer Kette. Genau
 * eine Session führt (`leading`); die Quelle wechselt (`moving`, nach `lead_moving`
 * ohne Abschluss) und gibt ab (`moved`, nach `lead_moved`); ein frisch angelegtes
 * Ziel ist gesperrt, bis die Führung ankommt (`locked` bis `lead_arrived`).
 * Ereignisart ist `system`, alles wächst nur additiv.
 */
export const LEAD_STATES = ["leading", "moving", "moved", "locked"] as const;
export const LeadState = z.enum(LEAD_STATES);
export type LeadState = (typeof LEAD_STATES)[number];

/** Ziel eines Wechsels: eine neue Session mit Adapter und Modell oder die Rückkehr in eine verknüpfte, ruhige Session. */
export const LeadTarget = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new"), adapter: z.string().min(1), model: z.string().min(1).max(200).nullable() }),
  z.object({ kind: z.literal("existing"), sessionId: z.string().min(1) }),
]);
export type LeadTarget = z.infer<typeof LeadTarget>;

/** Schritt 1 — Vorbereiten: die Quelle ist ruhig, der Wechsel ist angemeldet. */
export const LeadMovingEvent = z.object({
  kind: z.literal("session.lead_moving"),
  requestId: z.uuid(),
  target: LeadTarget,
  /**
   * EPIC-P117 T117.14 (ADR-0155 §1): SHA-256 über Quelle, Ziel und Übergabetext — dieselbe Auftrags-ID
   * mit anderem Inhalt ist ein Konflikt. Fehlt das Feld (altes Journal), ist der Inhalt „unbekannt".
   */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
export type LeadMovingEvent = z.infer<typeof LeadMovingEvent>;

/** Schritt 4 — Verbuchen: die Führung liegt jetzt bei `to`; die Quelle ist nicht mehr frei. */
export const LeadMovedEvent = z.object({
  kind: z.literal("session.lead_moved"),
  requestId: z.uuid(),
  to: z.string().min(1),
});
export type LeadMovedEvent = z.infer<typeof LeadMovedEvent>;

/** Schritt 5 — Ankunft am Ziel: erst jetzt darf dort gearbeitet werden. */
export const LeadArrivedEvent = z.object({
  kind: z.literal("session.lead_arrived"),
  requestId: z.uuid(),
  from: z.string().min(1),
});
export type LeadArrivedEvent = z.infer<typeof LeadArrivedEvent>;

/** Sicherer Fehlschlag an der Quelle: sie ist wieder frei. */
export const LeadMoveFailedEvent = z.object({
  kind: z.literal("session.lead_move_failed"),
  requestId: z.uuid(),
  reason: z.string().min(1),
});
export type LeadMoveFailedEvent = z.infer<typeof LeadMoveFailedEvent>;

/** Die Quelle holt die Führung zurück, weil keine Session der Kette führt. */
export const LeadReclaimedEvent = z.object({
  kind: z.literal("session.lead_reclaimed"),
  requestId: z.uuid(),
});
export type LeadReclaimedEvent = z.infer<typeof LeadReclaimedEvent>;

/** Alles, was die Führung im Journal bewegt — im Strom erkennbar am Präfix `session.lead_`. */
export const LeadEvent = z.discriminatedUnion("kind", [LeadMovingEvent, LeadMovedEvent, LeadArrivedEvent, LeadMoveFailedEvent, LeadReclaimedEvent]);
export type LeadEvent = z.infer<typeof LeadEvent>;

/** Schritt 2 — `session.created` eines neuen Ziels trägt `lead`: die Session bleibt gesperrt, bis `lead_arrived` kommt. */
export const LeadCreated = z.object({ requestId: z.uuid() });
export type LeadCreated = z.infer<typeof LeadCreated>;
