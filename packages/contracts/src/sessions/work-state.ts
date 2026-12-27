import { z } from "zod";

/**
 * EPIC-P123 T123.2 / ADR-0160: Arbeitsstand einer Session aus Git — gemessen, nie geraten.
 * Additiv an `GET /api/sessions` (Feld `workState`). Kurzform für die Liste (K5): Zahlen statt
 * Dateilisten, die Details bleiben bei den bestehenden Abrufen. Was nicht messbar ist, ist `null`
 * oder „unbekannt“ — nie 0 und nie „fertig“.
 */
export const WorkState = z
  .object({
    outcome: z.enum(["measured", "workdir-missing", "unknown"]),
    /** Grund bei `unknown`: kein Git, Messung misslungen, noch nicht gemessen. */
    reason: z.enum(["no-git", "measure-failed", "not-measured"]).nullable(),
    /** Geänderte Dateien im Arbeitsordner; bei `changedTruncated` eine Untergrenze. `null` = nicht gemessen. */
    changedFiles: z.number().int().min(0).nullable(),
    changedTruncated: z.boolean(),
    /** Commits vor der Basis. `null` = nicht gezählt. */
    ahead: z.number().int().min(0).nullable(),
    /** Commits hinter der Basis; gegen die Basis einer Session ohne Bedeutung, dann `null`. */
    behind: z.number().int().min(0).nullable(),
    /** Wogegen gezählt wurde: der Hauptzweig des Ferns oder — an einem losgelösten Kopf ohne Hauptzweig des Ferns — die Basis der Session. */
    base: z.enum(["main", "session-base"]).nullable(),
    /** Fehlerklasse der letzten misslungenen Messung; die Zahlen sind dann der letzte gute Wert. */
    staleError: z.enum(["timeout", "failed"]).nullable(),
    /** Zeitpunkt der letzten guten Messung (ISO); `null` = noch nie gemessen. */
    measuredAt: z.string().nullable(),
  })
  .strict();
export type WorkState = z.infer<typeof WorkState>;

/** Noch nicht gemessen — steht an jeder Session, bis die erste Messung eintrifft. */
export const WORK_STATE_NOT_MEASURED: WorkState = {
  outcome: "unknown",
  reason: "not-measured",
  changedFiles: null,
  changedTruncated: false,
  ahead: null,
  behind: null,
  base: null,
  staleError: null,
  measuredAt: null,
};
