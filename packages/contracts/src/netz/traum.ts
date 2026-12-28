import { z } from "zod";

/**
 * EPIC-P110 T110.10: der Prüflauf des Traumzyklus. Er liest nur: Befunde je Host und Reihe, wo es ein
 * sicheres Kommando gibt mit Vorschlag. Ausgeführt wird nichts — Fixes und Freigaben sind T110.11/T110.12.
 */

export const NETZ_TRAUM_REIHEN = ["disk", "tote_dateien", "dienste", "logs", "backups", "ssd"] as const;
export type NetzTraumReihe = (typeof NETZ_TRAUM_REIHEN)[number];

export const NetzTraumBefund = z.object({
  reihe: z.enum(NETZ_TRAUM_REIHEN),
  host: z.string().min(1),
  stufe: z.enum(["info", "warn", "crit"]),
  /** Einhängepunkt, Datei, Dienst oder Backup-Kennung. */
  gegenstand: z.string().min(1).max(600),
  befund: z.string().min(1).max(200),
  /** Kommando, das ein Mensch ausführen kann; null = erst ansehen. */
  vorschlag: z.string().max(800).nullable(),
});
export type NetzTraumBefund = z.infer<typeof NetzTraumBefund>;

export const NetzTraumReport = z.object({
  generatedAt: z.string(),
  befunde: z.array(NetzTraumBefund).max(500),
  /** Zahl der Befunde über der Grenze. */
  truncated: z.number().int().nonnegative().default(0),
  /** Hosts, deren nächtliche Reihe fehlt: Logs und tote Dateien sind dort ungeprüft, nicht sauber. */
  ohneNachtlauf: z.array(z.string()).max(64),
  /** Quellen, die die nächtliche Reihe nicht lesen konnte, als „host: Meldung“. */
  meldungen: z.array(z.string().max(300)).max(100),
});
export type NetzTraumReport = z.infer<typeof NetzTraumReport>;
