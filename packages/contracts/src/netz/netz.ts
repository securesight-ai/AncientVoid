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
export const NETZ_ALARM_KINDS = ["disk_used", "swap_used", "backup_stale", "service_failed", "ssd_read_disturb"] as const;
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

/** Abgeschnittene Einträge: wie viele nicht mehr im Bericht stehen. Fehlt das Feld, ist nichts abgeschnitten. */
export const NetzTruncated = z.number().int().nonnegative().default(0);

/** Grenzen des Berichts (ADR-0154): Hosts je Bericht, Einträge je Liste, Alarme je Host. Was darüber hinausgeht, zählt `truncated`. */
export const NETZ_GRENZEN = { hosts: 64, liste: 32, alarme: 64 } as const;

/** Dienst laut Soll-Liste oder Ist-Zustand; `status` ist der Zustand der Unit/des Containers. */
export const NetzDienst = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  status: z.enum(["running", "failed", "stopped", "unknown"]),
  /** ISO 8601: Seit wann der Zustand anhält; null = unbekannt. */
  seit: z.string().nullable(),
  /** RAM in MB; null = nicht gemeldet. */
  ramMb: z.number().nullable(),
  /** CPU in Prozent; null = nicht gemeldet. */
  cpuPercent: z.number().nullable(),
});
export type NetzDienst = z.infer<typeof NetzDienst>;

/** SSD-Datei mit Lesemuster und Geschwindigkeit (EPIC-P110 T110.21). */
export const NetzSSDDatei = z.object({
  pfad: z.string().min(1).max(500),
  groesseBytes: z.number().int().nonnegative(),
  /** Geschätzte vollständige Lesevorgänge pro Woche. */
  lesungenProWoche: z.number().int().nonnegative(),
  /** Aktuelle Lesegeschwindigkeit in MB/s. */
  lesegeschwindigkeitMBs: z.number().nonnegative(),
  /** Lesegeschwindigkeit vor 30 Tagen in MB/s; null = nicht gemessen. */
  lesegeschwindigkeitVor30TagenMBs: z.number().nonnegative().nullable(),
  /** Degradation in Prozent; null = nicht berechenbar. */
  degradationProzent: z.number().min(0).max(100).nullable(),
  /** ISO 8601: Letzter Refresh (Neuschreiben); null = nie. */
  letzterRefresh: z.string().nullable(),
});
export type NetzSSDDatei = z.infer<typeof NetzSSDDatei>;

export const NetzStateHost = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** Meldung des Messdienstes („keine Antwort seit …") oder „noch kein Messwert"; null = der Host antwortet. */
  error: z.string().max(200).nullable(),
  level: z.enum(NETZ_LEVELS),
  disks: z.array(NetzDisk).max(NETZ_GRENZEN.liste),
  /** null = kein Swap oder nicht gemeldet. */
  swapUsedPercent: z.number().min(0).max(100).nullable(),
  backups: z.array(NetzBackup).max(NETZ_GRENZEN.liste),
  /** Dienste (Units/Container) des Hosts; leer, wenn nicht gesammelt. */
  dienste: z.array(NetzDienst).max(NETZ_GRENZEN.liste).default([]),
  /** Große Dateien mit SSD-Lesemuster; leer, wenn nicht gesammelt. */
  ssdDateien: z.array(NetzSSDDatei).max(NETZ_GRENZEN.liste).default([]),
  alarms: z.array(NetzAlarm).max(NETZ_GRENZEN.alarme),
  /** Zahl der Einträge dieses Hosts (Platten, Backups, Alarme), die wegen der Listengrenzen fehlen. */
  truncated: NetzTruncated,
});
export type NetzStateHost = z.infer<typeof NetzStateHost>;

/**
 * Ist-Quellen, die der Hub in dieser Konfiguration nicht lesen kann — der Bericht ist ohne sie
 * unvollständig, nicht beruhigend: `messwerte` (kein Messdienst), `peers` (nur eigene und SSH-Hosts),
 * `stempel` (keine Backup-Stempel). Fehlt das Feld, fehlt keine Quelle.
 */
export const NetzFehlendeQuellen = z.array(z.string().min(1).max(40)).max(16).default([]);

/** `GET /api/netz/state` — REST, kein Event; für die vier Hosts des Solls unter 4 KB (ADR-0154). */
export const NetzStateReport = z.object({
  generatedAt: z.string(),
  hosts: z.array(NetzStateHost).max(NETZ_GRENZEN.hosts),
  /** Zahl der Hosts, die wegen der Grenze von 64 nicht mehr im Bericht stehen. */
  truncated: NetzTruncated,
  fehlendeQuellen: NetzFehlendeQuellen,
});
export type NetzStateReport = z.infer<typeof NetzStateReport>;
