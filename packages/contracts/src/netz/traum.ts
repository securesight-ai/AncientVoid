import { z } from "zod";

/**
 * EPIC-P110 T110.10: der Prüflauf des Traumzyklus. Er liest nur: Befunde je Host und Reihe, wo es ein
 * sicheres Kommando gibt mit Vorschlag. Ausgeführt wird nichts — Fixes und Freigaben sind T110.11/T110.12.
 */

export const NETZ_TRAUM_REIHEN = ["disk", "tote_dateien", "dienste", "logs", "backups", "ssd", "drift", "fehlkonfig"] as const;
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

/** `GET /api/netz/traeume` — vergangene Läufe und was aus ihren Vorhaben wurde (Protokoll, AC-P110-5). */
export const NetzTraeumeReport = z.object({
  laeufe: z.array(z.object({ datum: z.string(), zeit: z.string(), befunde: z.number().int().nonnegative() })).max(30),
  aktionen: z
    .array(
      z.object({
        datum: z.string(),
        zeit: z.string(),
        art: z.string().max(40),
        ziel: z.string().max(600),
        ausloeser: z.enum(["allowlist", "freigabe"]),
        /** offen/pending, laeuft, erledigt, gescheitert, rejected, timed_out. */
        zustand: z.string().max(20),
        ausgabe: z.string().max(8000),
      }),
    )
    .max(100),
});
export type NetzTraeumeReport = z.infer<typeof NetzTraeumeReport>;

export const paketCheckPath = "/api/netz/traum/pakete";
export const paketRepo = "securesight-ai/AncientVoid";
const optionen = z.object({
  enabled: z.boolean(),
  stunde: z.number().int().min(0).max(23),
  quelle: z.enum(["lokal", "osv"]),
  modell: z.string().max(100).regex(/^[a-zA-Z0-9._:/-]*$/),
});
export const PaketCheck = optionen.extend({
  datum: z.string().nullable(),
  checkedAt: z.string().nullable(),
  failed: z.boolean(),
  issues: z.array(z.object({
    id: z.string(), paket: z.string(), hinweis: z.string(), seit: z.string(),
    entscheidung: z.union([z.literal("nein"), z.literal("unklar"), z.number().int().positive()]).optional(),
  })),
  erklaerung: z.string().optional(),
});
export type PaketCheck = z.infer<typeof PaketCheck>;
export const PaketCheckUpdate = z.union([
  optionen.partial().strict(),
  z.object({ id: z.string(), seit: z.string(), ja: z.boolean() }).strict(),
]);
export type PaketCheckUpdate = z.infer<typeof PaketCheckUpdate>;
export function paketTitel(issue: PaketCheck["issues"][number]): string {
  return `npm: ${issue.paket} · ${issue.hinweis}`;
}
