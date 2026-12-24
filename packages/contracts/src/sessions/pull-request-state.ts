import { z } from "zod";

/**
 * EPIC-P123 T123.3 / ADR-0163: Zustand des PRs am Zweig einer Session — vom Forge gelesen, nie geschlossen.
 * Additiv an `GET /api/sessions` (Feld `pullRequest`). Der Titel ist Daten: reiner Text, nie Auszeichnung
 * (PRD §8.5), höchstens 200 Zeichen (K5). Was der Forge nicht hergibt, ist `unknown` — nie „kein PR“.
 */
export const PullRequestState = z
  .object({
    /** `none`: der Forge hat geantwortet, an diesem Zweig gab es nie einen PR. */
    outcome: z.enum(["open", "merged", "closed", "none", "unknown"]),
    /** Nummer am Forge; `null` ohne PR oder ohne Ablesbarkeit. */
    number: z.number().int().positive().nullable(),
    /** Titel als reiner Text (≤ 200 Zeichen); `null` ohne PR oder ohne Ablesbarkeit. */
    title: z.string().max(200).nullable(),
    /** Fehlerklasse der letzten misslungenen Messung; `null` = gemessen oder noch nicht gemessen. */
    error: z.enum(["rate-limited", "timeout", "offline", "no-credentials", "unsupported-host", "failed"]).nullable(),
    /** CI des PRs: `pending` läuft oder wartet, `green` bestanden, `red` fehlgeschlagen; `null` ohne PR, ohne Checks oder ohne Ablesbarkeit. */
    ci: z.enum(["pending", "green", "red"]).nullable(),
    /** Zeitpunkt der letzten guten Messung (ISO); `null` = noch nie gemessen. */
    measuredAt: z.string().nullable(),
  })
  .strict();
export type PullRequestState = z.infer<typeof PullRequestState>;

/** Noch nicht gemessen — steht an jeder Session, bis die erste Messung eintrifft; auch an Sessions ohne Zweig. */
export const PULL_REQUEST_NOT_MEASURED: PullRequestState = {
  outcome: "unknown",
  number: null,
  title: null,
  error: null,
  ci: null,
  measuredAt: null,
};
