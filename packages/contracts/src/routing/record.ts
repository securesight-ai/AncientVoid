import { z } from "zod";
import { RoutingJournalEntry } from "./decision.ts";

/**
 * EPIC-P102 T102.4 (ADR-0159 §8): was das Journal zu einer Entscheidung festhält — den
 * Eintrag selbst, den Aufgabentext samt Verfasser und später die Rückmeldung.
 */

/** Gedeckelt, damit die Journalzeile unter K5 bleibt. */
export const ROUTING_TEXT_MAX = 500;

/** Der Verfasser entscheidet über die Rechte am Text (Router-Datensatz, EPIC-P102 §3.9). */
export const RoutingTaskText = z
  .object({
    value: z.string().trim().min(1).max(ROUTING_TEXT_MAX),
    author: z.enum(["human", "coordinator"]),
  })
  .strict();
export type RoutingTaskText = z.infer<typeof RoutingTaskText>;

export const RoutingFeedback = z
  .object({
    /** ISO-8601 UTC, vom Aufrufer. */
    at: z.string().min(1),
    /** `no_result`: der Worker endete ohne Ergebnis (ADR-0159 Regel 4). */
    check: z.enum(["passed", "failed", "no_result"]),
    attempts: z.number().int().min(1),
    /** null = nicht gemessen; nie als 0 geschrieben. */
    tokens: z.number().int().min(0).nullable(),
    durationMs: z.number().int().min(0).nullable(),
    costUsd: z.number().min(0).nullable(),
    /** Verstöße gegen die Skill-Karte (T102.5); leer = keiner festgestellt. */
    violations: z.array(z.enum(["check_not_run", "outside_frame"])).max(2),
    /** S-Stichprobe; `verdict: null` = gezogen, noch nicht geprüft. null = nicht gezogen. */
    sample: z
      .object({
        reason: z.enum(["test_change", "every_tenth"]),
        verdict: z.enum(["passed", "failed"]).nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type RoutingFeedback = z.infer<typeof RoutingFeedback>;

export const RoutingRecord = z
  .object({
    id: z.string().min(1).max(64),
    /** Projekt des Laufs — die Prüfmenge des Routers wird nach Projekt getrennt. */
    project: z.string().min(1).max(200).nullable(),
    entry: RoutingJournalEntry,
    text: RoutingTaskText.nullable(),
    feedback: RoutingFeedback.nullable(),
  })
  .strict();
export type RoutingRecord = z.infer<typeof RoutingRecord>;
