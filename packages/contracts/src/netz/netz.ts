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

const isoOderNull = z.string().nullable();

/**
 * Ein RAID eines Hosts, wie der Abzug es zeigt (ADR-0173). `seit` ist ISO 8601 des ersten Abzugs, der den
 * Zustand zeigte; null = nicht bekannt. `NetzHostAbzug` trägt nur Arrays ohne Redundanz, die Dienste-Liste alle.
 */
export const NetzRaid = z.object({ name: z.string().min(1).max(120), ebene: z.string().nullable(), aktive: z.number().int().nullable(), mitglieder: z.number().int().nullable(), seit: isoOderNull });
export type NetzRaid = z.infer<typeof NetzRaid>;

/**
 * Die Regeln aus ADR-0154, die einen Alarm auslösen können. `service_*` und `raid_degraded` lesen den
 * Abzug der Hosts (ADR-0173): `service_failed` ist eine fehlgeschlagene Unit, `service_drift` ein Dienst
 * des Solls, der auf seinem Host nicht läuft, `raid_degraded` ein RAID ohne Redundanz, `read_slow` eine
 * große Datei, die dauerhaft deutlich langsamer liest (Read Disturb).
 */
export const NETZ_ALARM_KINDS = ["disk_used", "swap_used", "backup_stale", "service_failed", "service_drift", "raid_degraded", "read_slow"] as const;
export type NetzAlarmKind = (typeof NETZ_ALARM_KINDS)[number];

/**
 * Ein Alarm trägt immer „seit wann“ (Ruhe, ADR-0154): Ohne Zeitanker gibt es keinen Alarm,
 * nur einen nicht gemeldeten Wert.
 */
export const NetzAlarm = z.object({
  kind: z.enum(NETZ_ALARM_KINDS),
  level: z.enum(NETZ_ALARM_LEVELS),
  /** Einhängepunkt, `swap`, die Backup-Kennung aus der Soll-Liste, eine Unit, ein Soll-Dienst oder ein Dateipfad. */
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

/** Grenzen des Berichts (ADR-0154): Hosts je Bericht, Einträge je Liste, Alarme je Host, Dienste je Host. Was darüber hinausgeht, zählt `truncated`. */
export const NETZ_GRENZEN = { hosts: 64, liste: 32, alarme: 64, dienste: 200 } as const;

/**
 * Ist-Quellen, die der Hub in dieser Konfiguration nicht lesen kann — der Bericht ist ohne sie
 * unvollständig, nicht beruhigend: `messwerte` (kein Messdienst), `peers` (nur eigene und SSH-Hosts),
 * `stempel` (keine Backup-Stempel), `abzug` (kein Sammler der Abzüge). Fehlt das Feld, fehlt keine Quelle.
 */
export const NetzFehlendeQuellen = z.array(z.string().min(1).max(40)).max(16).default([]);

/** Wie ein Dienst gesehen wird: Unit des Systems, Unit des Benutzers oder Container. */
export const NETZ_DIENST_ARTEN = ["unit", "user-unit", "container"] as const;
export type NetzDienstArt = (typeof NETZ_DIENST_ARTEN)[number];

/** Zustand eines Dienstes; `unknown`, wenn der Host ihn nicht sagen kann. */
export const NETZ_DIENST_STATUS = ["running", "failed", "stopped", "unknown"] as const;
export type NetzDienstStatus = (typeof NETZ_DIENST_STATUS)[number];

/**
 * Ein Dienst eines Hosts, wie der Abzug ihn zeigt (ADR-0173). `seit` ist der Anfang des Zustands: den
 * nennt der Host für Units, sonst der erste Abzug, der den Zustand zeigte. `cpuPercent` ist der Anteil
 * zwischen zwei Abzügen — nach einem Abzug steht dort null.
 */
export const NetzDienst = z.object({
  /** Name der Unit (mit Endung) oder Kennung des Containers. */
  id: z.string().min(1).max(200),
  art: z.enum(NETZ_DIENST_ARTEN),
  /** Beschreibung der Unit oder Name des Containers. */
  name: z.string().min(1).max(200),
  status: z.enum(NETZ_DIENST_STATUS),
  seit: z.string().nullable(),
  /** Hauptspeicher in MB; null = nicht gemessen. */
  ramMb: z.number().nonnegative().nullable(),
  /** CPU-Anteil in Prozent; null = nicht gemessen. */
  cpuPercent: z.number().nonnegative().nullable(),
  /** Name aus dem Soll (`dienste` der Soll-Liste), sonst null. */
  soll: z.string().min(1).max(120).nullable(),
});
export type NetzDienst = z.infer<typeof NetzDienst>;

/** Dienste eines Hosts; `fehler` sagt, warum die Liste nicht aktuell ist. */
export const NetzDiensteHost = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** ISO 8601 des letzten erfolgreichen Abzugs; null = noch keiner. */
  gesammeltUm: z.string().nullable(),
  /** Meldung des letzten scheiternden Abzugs oder „keine Antwort seit …“; null = der Abzug ist aktuell. */
  fehler: z.string().max(200).nullable(),
  dienste: z.array(NetzDienst).max(NETZ_GRENZEN.dienste),
  /** Alle RAID-Arrays des Hosts aus demselben Abzug. Fehlt das Feld, kennt die Liste keins. */
  raid: z.array(NetzRaid).max(16).default([]),
  /** Zahl der Dienste, die wegen der Listengrenze fehlen. */
  truncated: NetzTruncated,
});
export type NetzDiensteHost = z.infer<typeof NetzDiensteHost>;

/** `GET /api/netz/dienste` — die Listen stehen in eigenen Routen, der Zustandsbericht bleibt klein (ADR-0173). */
export const NetzDiensteReport = z.object({
  hosts: z.array(NetzDiensteHost).max(NETZ_GRENZEN.hosts),
  truncated: NetzTruncated,
  fehlendeQuellen: NetzFehlendeQuellen,
});
export type NetzDiensteReport = z.infer<typeof NetzDiensteReport>;

/**
 * `GET /api/netz/abzug` — der eigene Abzug eines Hubs, für den Home-Hub (ADR-0173 §4): Ist ohne Bewertung.
 * Ein Peer liest ihn über sein Fleet-Token (ADR-0017, `FLEET_ROUTABLE`); bewertet wird am Home-Hub, nach
 * dessen Regeln und Soll — eine Regelquelle (ADR-0154).
 */
export const NetzHostAbzug = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** ISO 8601 des letzten gelungenen Abzugs; null = noch keiner. */
  gesammeltUm: isoOderNull,
  /** Meldung, warum der Abzug nicht aktuell ist; null = aktuell. */
  fehler: z.string().max(200).nullable(),
  dienste: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        art: z.enum(NETZ_DIENST_ARTEN),
        status: z.enum(NETZ_DIENST_STATUS),
        seit: isoOderNull,
        exitCode: z.number().int().nullable(),
        beendet: isoOderNull,
      }),
    )
    .max(NETZ_GRENZEN.dienste),
  /** Nur die Arrays ohne Redundanz. */
  raid: z.array(NetzRaid).max(16),
  stempel: z
    .array(z.object({ kennung: z.string().min(1).max(120), zeit: isoOderNull, bytes: z.number().int().nonnegative().nullable(), inhalt: z.string().nullable(), fehler: z.string().nullable() }))
    .max(64),
  /** Beginn jeder Soll-Abweichung der Dienste dieses Hosts (ISO 8601). */
  sollFehltSeit: z.array(z.object({ dienst: z.string().min(1).max(120), seit: z.string().min(1) })).max(64),
});
export type NetzHostAbzug = z.infer<typeof NetzHostAbzug>;

export const NetzStateHost = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** Pfad der Vault-Notiz, die sagt, warum es diesen Host gibt („Warum“-Link); null = keine genannt, auch bei einem Hub, der das Feld nicht kennt. */
  warumd: z.string().max(300).nullable().default(null),
  /** Meldung des Messdienstes („keine Antwort seit …“) oder „noch kein Messwert“; null = der Host antwortet. */
  error: z.string().max(200).nullable(),
  level: z.enum(NETZ_LEVELS),
  disks: z.array(NetzDisk).max(NETZ_GRENZEN.liste),
  /** null = kein Swap oder nicht gemeldet. */
  swapUsedPercent: z.number().min(0).max(100).nullable(),
  backups: z.array(NetzBackup).max(NETZ_GRENZEN.liste),
  alarms: z.array(NetzAlarm).max(NETZ_GRENZEN.alarme),
  /** Zahl der Einträge dieses Hosts (Platten, Backups, Alarme), die wegen der Listengrenzen fehlen. */
  truncated: NetzTruncated,
});
export type NetzStateHost = z.infer<typeof NetzStateHost>;

/** `GET /api/netz/state` — REST, kein Event; für die vier Hosts des Solls unter 4 KB (ADR-0154). */
export const NetzStateReport = z.object({
  generatedAt: z.string(),
  hosts: z.array(NetzStateHost).max(NETZ_GRENZEN.hosts),
  /** Zahl der Hosts, die wegen der Grenze von 64 nicht mehr im Bericht stehen. */
  truncated: NetzTruncated,
  fehlendeQuellen: NetzFehlendeQuellen,
});
export type NetzStateReport = z.infer<typeof NetzStateReport>;
