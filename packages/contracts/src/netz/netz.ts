import { z } from "zod";

/**
 * EPIC-P110 (ADR-0154): Netz-Zustand. Der Hub ist die einzige Stelle, die den Zustand der
 * Hosts bewertet. Der Bericht trägt je Host die Ist-Werte, die abgeleiteten Alarme und die
 * Ampel; er ist ein Read-Model ohne eigenen Zustand. Erweiterungen sind additive Felder.
 */

/** Stufen eines Alarms. */
export const NETZ_ALARM_LEVELS = ["warn", "crit"] as const;
export type NetzAlarmLevel = (typeof NETZ_ALARM_LEVELS)[number];

/** Ampel je Host: höchste Stufe der Alarme; ohne Alarm `ok`. */
export const NETZ_LEVELS = ["ok", "warn", "crit"] as const;
export type NetzLevel = (typeof NETZ_LEVELS)[number];

/** Die Regeln aus ADR-0154, die einen Alarm auslösen können. */
export const NETZ_ALARM_KINDS = ["disk_used", "swap_used", "backup_stale"] as const;
export type NetzAlarmKind = (typeof NETZ_ALARM_KINDS)[number];

/**
 * Ein Alarm trägt immer „seit wann“ (Ruhe, ADR-0154): Ohne Zeitanker gibt es keinen Alarm,
 * nur einen nicht gemeldeten Wert.
 */
export const NetzAlarm = z.object({
  kind: z.enum(NETZ_ALARM_KINDS),
  level: z.enum(NETZ_ALARM_LEVELS),
  /** Einhängepunkt, `swap` oder die Backup-Kennung aus der Soll-Liste. */
  subject: z.string().min(1).max(200),
  /** ISO 8601: Anfang des ununterbrochenen Zustands. */
  since: z.string().min(1),
});
export type NetzAlarm = z.infer<typeof NetzAlarm>;

export const NetzDisk = z.object({ mount: z.string().min(1).max(200), usedPercent: z.number().min(0).max(100) });
export type NetzDisk = z.infer<typeof NetzDisk>;

/** Backup laut Soll-Liste; `lastOk: null` = kein Stempel gemeldet. */
export const NetzBackup = z.object({ id: z.string().min(1).max(120), lastOk: z.string().nullable() });
export type NetzBackup = z.infer<typeof NetzBackup>;

export const NetzStateHost = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** Meldung des Messdienstes („keine Antwort seit …“) oder „noch kein Messwert“; null = der Host antwortet. */
  error: z.string().max(200).nullable(),
  level: z.enum(NETZ_LEVELS),
  disks: z.array(NetzDisk).max(32),
  /** null = kein Swap oder nicht gemeldet. */
  swapUsedPercent: z.number().min(0).max(100).nullable(),
  backups: z.array(NetzBackup).max(32),
  alarms: z.array(NetzAlarm).max(64),
});
export type NetzStateHost = z.infer<typeof NetzStateHost>;

/** `GET /api/netz/state` — REST, kein Event; für die vier Hosts des Solls unter 4 KB (ADR-0154). */
export const NetzStateReport = z.object({ generatedAt: z.string(), hosts: z.array(NetzStateHost).max(64) });
export type NetzStateReport = z.infer<typeof NetzStateReport>;
