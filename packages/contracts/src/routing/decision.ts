import { z } from "zod";
import { RoutingTask, RoutingTier } from "./task.ts";

/**
 * EPIC-P102 (ADR-0159): Ergebnis der Entscheidungsfunktion und sein Journal-Eintrag.
 * `excluded` führt jeden Kandidaten, der nicht gewählt wurde, mit dem entscheidenden Grund —
 * die Entscheidung ist damit ohne Nachrechnen nachvollziehbar.
 */

/** Ein Grund: ein stabiler Code für Maschinen, ein Satz für Menschen. */
export const ROUTING_REASON_CODES = [
  // Regel 1 — Boden aus Klasse, Risiko und Prüfbarkeit
  "class_floor",
  "class_origin",
  "risk_floor",
  "no_check",
  // Regel 3 und 4 — Wahl der Stufe und des Anbieters, Eskalation
  "escalation",
  "lowest_tier",
  "local_first",
  "largest_reserve",
  "fewer_running",
  "policy_order",
  // Regel 2 und 5 — Ausschluss und unbekannte Verfügbarkeit
  "below_floor",
  "not_allowlisted",
  "availability_unknown",
  // §3.4 — Verfügbarkeit: Kontingent, Parallelität, lokaler Anbieter
  "quota_scarce",
  "quota_unknown",
  "quota_exhausted",
  "rate_limited",
  "parallelism_limit",
  "measurement_lock",
  "tunnel_down",
  "local_unhealthy",
  "slot_unknown",
  "local_busy",
] as const;
export const RoutingReasonCode = z.enum(ROUTING_REASON_CODES);
export type RoutingReasonCode = (typeof ROUTING_REASON_CODES)[number];

export const RoutingReason = z.object({ code: RoutingReasonCode, text: z.string().min(1).max(200) }).strict();
export type RoutingReason = z.infer<typeof RoutingReason>;

/** Ein Modell eines Anbieters in einer Stufe. */
export const RoutingCandidate = z
  .object({
    adapter: z.string().min(1).max(64),
    model: z.string().min(1).max(120),
    tier: RoutingTier,
  })
  .strict();
export type RoutingCandidate = z.infer<typeof RoutingCandidate>;

export const ExcludedRoutingCandidate = z
  .object({
    candidate: RoutingCandidate,
    reason: RoutingReason,
  })
  .strict();
export type ExcludedRoutingCandidate = z.infer<typeof ExcludedRoutingCandidate>;

/**
 * Beide Varianten teilen Boden und Gründe — auch `blocked` sagt, woran es lag. Die Listen sind
 * nicht gedeckelt: ein Kandidat entspricht einem Modell der Policy, und die Größe des
 * Journal-Eintrags prüft der Schreiber (K5).
 */
const DECISION_BASE = {
  /** Boden nach Regel 1 und Eskalation. */
  floor: RoutingTier,
  reasons: z.array(RoutingReason).min(1),
} as const;

export const RoutingDecision = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("routed"),
      adapter: z.string().min(1).max(64),
      model: z.string().min(1).max(120),
      tier: RoutingTier,
      ...DECISION_BASE,
      /** Die zulässigen Kandidaten in bevorzugter Reihenfolge, der Gewinner zuerst. */
      candidates: z.array(RoutingCandidate).min(1),
      excluded: z.array(ExcludedRoutingCandidate),
    })
    .strict(),
  z
    .object({
      outcome: z.literal("blocked"),
      ...DECISION_BASE,
      /** Leer per Definition — das Feld steht dennoch, damit Leser nicht zweimal verzweigen. */
      candidates: z.array(RoutingCandidate).max(0),
      excluded: z.array(ExcludedRoutingCandidate),
    })
    .strict(),
]);
export type RoutingDecision = z.infer<typeof RoutingDecision>;

/**
 * Der Journal-Eintrag einer Entscheidung (T102.4 schreibt ihn): Aufgabe, Entscheidung und Bezug
 * des Laufs, aus JSONL rekonstruierbar (K7). Er muss serialisiert unter K5 bleiben — die Größe
 * prüft der Schreiber vor dem Schreiben, denn über 4 KB lagert die EventStore ihn als Blob aus.
 */
export const RoutingJournalEntry = z
  .object({
    version: z.literal(1),
    /** ISO-8601 UTC, vom Aufrufer — die Entscheidungsfunktion hat keine Uhr. */
    at: z.string().min(1),
    scope: z
      .object({
        /** Art des Laufs als freies Wort (z. B. swarm, loop, session) — keine festen Werte, künftige Läufe sollen alte Leser nicht brechen. */
        kind: z.string().min(1).max(32),
        id: z.string().min(1).max(200),
        /** Kennung der Aufgabe im Lauf (Task-ID, Epic-Zeile); null = ohne Bezug. */
        task: z.string().max(200).nullable(),
      })
      .strict(),
    task: RoutingTask,
    decision: RoutingDecision,
  })
  .strict();
export type RoutingJournalEntry = z.infer<typeof RoutingJournalEntry>;
