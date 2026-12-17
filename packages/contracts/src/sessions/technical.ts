import { z } from "zod";

/**
 * EPIC-P117 T117.10 / ADR-0155 §1 und §3: die technische Session — eine Session, die keine
 * sichtbare Arbeit ist, sondern einem Auftrag dient (Zweitmeinung). Sie behält eigene ID, native
 * Referenz und Ereignisse; ihr Merkmal steht an ihrem ersten Ereignis und ändert sich nie mehr.
 * Alles hier wächst nur additiv: Unbekannte Zusatzfelder werden geduldet.
 */

/** Die Arten einer technischen Session — der Wert von `session.created.technical`. */
export const SESSION_TECHNICAL = ["second_opinion"] as const;
export const SessionTechnical = z.enum(SESSION_TECHNICAL);
export type SessionTechnical = (typeof SESSION_TECHNICAL)[number];

/**
 * Das Merkmal am `session.created` eines Zweitmeinungs-Ziels (ADR-0155 §3 „Ziel“): die Art und
 * der Auftrag, zu dem es gehört. Die übrigen Felder des Ereignisses bleiben, wie sie sind — die
 * Faltung (K7) und der Wächter der Einmal-Session lesen nur diese beiden.
 */
export const TechnicalCreated = z.object({
  kind: z.literal("session.created"),
  technical: SessionTechnical,
  requestId: z.uuid(),
});
export type TechnicalCreated = z.infer<typeof TechnicalCreated>;

/**
 * `SessionSpec.args.secondOpinion` eines Ziels — adapter-spezifisch und streng: der Auftrag und
 * die Quelle, sonst nichts (kein Arbeitsverzeichnis, kein Modus). Setzt nur der Hub, beim Start
 * des isolierten Ziels; von außen ist es kein Start (ADR-0155 §3).
 */
export const SecondOpinionArgs = z
  .object({
    requestId: z.uuid(),
    sourceSessionId: z.string().min(1),
  })
  .strict();
export type SecondOpinionArgs = z.infer<typeof SecondOpinionArgs>;
