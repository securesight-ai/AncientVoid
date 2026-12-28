import type { NetzDienstArt, NetzDienstStatus } from "@ancientvoid/contracts";

/** Ein Abschnitt des Abzugs: seine Zeilen und die Meldungen, warum eine Quelle nicht lesbar war. */
interface Abschnitt {
  readonly zeilen: readonly string[];
  readonly meldungen: string[];
}

/**
 * Der Abzug eines Hosts (ADR-0173): was `scripts/netz-probe.sh` dort gelesen hat. Der Hub schickt der
 * Sonde nichts mit; was sie liest, steht allein im Skript auf dem Host.
 */
export interface Abzug {
  readonly version: number;
  /** `abzug`, `nacht` oder `leserate` — was die Sonde gelesen hat. */
  readonly modus: string;
  /** Wanduhr des Hosts beim Abzug in ms; null = nicht genannt. */
  readonly jetztMs: number | null;
  /** Laufzeit des Hosts in Sekunden; null = nicht genannt. */
  readonly uptimeSec: number | null;
  readonly abschnitte: ReadonlyMap<string, Abschnitt>;
}

/** Alle Meldungen („! …“) der Abschnitte mit diesem Anfang — die Gründe, warum Quellen stumm blieben. */
export function meldungen(abzug: Abzug, anfang: string): string[] {
  return [...abzug.abschnitte].filter(([name]) => name.startsWith(anfang)).flatMap(([, abschnitt]) => abschnitt.meldungen);
}

export type UnitArt = "unit" | "user-unit";

export interface UnitZustand {
  readonly art: UnitArt;
  readonly unit: string;
  readonly active: string;
  readonly beschreibung: string;
  /** Seit die Unit läuft; null = nie oder unbekannt. */
  readonly aktivSeitMs: number | null;
  /** Seit die Unit nicht mehr läuft; null = unbekannt. */
  readonly inaktivSeitMs: number | null;
  readonly ramBytes: number | null;
  /** Rechenzeit seit Start der Unit in ns; null = nicht gemessen. */
  readonly cpuNs: number | null;
}

export interface ContainerZustand {
  readonly id: string;
  readonly name: string;
  readonly zustand: string;
  readonly erstelltMs: number | null;
  /** Letzter Start; null = nie oder nicht lesbar. */
  readonly gestartetMs: number | null;
  readonly beendetMs: number | null;
  readonly exitCode: number | null;
}

export interface Socket {
  readonly protokoll: "tcp" | "udp";
  /** Adresse ohne Klammer und Zonenkennung, wie `0.0.0.0`, `127.0.0.1`, `::1`, `fe80::1`. */
  readonly adresse: string;
  readonly port: number;
  /** Wahr für `0.0.0.0`, `*` und `::`: lauscht auf jeder Schnittstelle. */
  readonly welt: boolean;
  /** Name des Prozesses, wo er ohne root lesbar war; sonst null. */
  readonly prozess: string | null;
  readonly pid: number | null;
}

/** Was die nächtliche Reihe über den laufenden Abzug hinaus liest — nur, was der Prüflauf auswertet. */
export interface Nachtlauf {
  /** Zeitpunkt des Laufs in ms. */
  readonly ts: number;
  readonly tmp: readonly DateiZeile[];
  readonly bak: readonly DateiZeile[];
  readonly logs: readonly DateiZeile[];
  readonly journalBytes: number | null;
  /** Einhängepunkte, die `/etc/fstab` beim Start verlangt. */
  readonly fstab: readonly string[];
  /** Was eingehängt ist; leer = nicht gelesen, dann folgt daraus nichts. */
  readonly mounts: readonly string[];
  readonly fehlkonfig: readonly Fehlkonfig[];
  readonly meldungen: readonly string[];
}

/** Eine Unit, ein Timer oder eine Cron-Zeile, die auf etwas zeigt, das es nicht gibt. */
export interface Fehlkonfig {
  readonly art: "unit" | "timer" | "cron";
  readonly name: string;
  readonly fehlt: string;
}

/** Ein Stempel eines Backups (ADR-0173): die Zeit der Datei ist der letzte Erfolg, ihre Größe der Stand eines Dumps. */
export interface StempelZeile {
  readonly kennung: string;
  /** Zeit der Stempel-Datei in ms; null = nicht lesbar. */
  readonly zeitMs: number | null;
  /** Größe der Datei in Bytes; null = nicht lesbar. */
  readonly bytes: number | null;
  /** Erste Zeile der Datei (bis 200 Zeichen), nur bei Dateien bis 1 KB — ein Dump ist ein Archiv; sonst null. */
  readonly inhalt: string | null;
  /** Meldung, warum der Stempel nicht lesbar war; null = gelesen. */
  readonly fehler: string | null;
}

export interface DateiZeile {
  readonly pfad: string;
  readonly bytes: number | null;
  readonly zeitMs: number | null;
}

export interface InodeBelegung {
  readonly mount: string;
  /** Genutzte Inodes in Prozent; null = das Dateisystem zählt keine (btrfs) oder der Wert fehlt. */
  readonly prozent: number | null;
  readonly benutzt: number | null;
  readonly gesamt: number | null;
}

export interface RaidArray {
  readonly name: string;
  /** `raid1`, `raid5`, `linear` … */
  readonly ebene: string | null;
  readonly aktive: number | null;
  readonly mitglieder: number | null;
  /** true = ohne Redundanz (ein Mitglied zu wenig oder eine Platte ausgefallen); false = vollständig; null = nicht lesbar. */
  readonly defekt: boolean | null;
}

/** Ein RAID ohne Redundanz und seit wann der Abzug es zeigt. */
export interface RaidFehler extends RaidArray {
  readonly seitMs: number | null;
}

/** Eine große Modell-Datei und wie schnell sie von der Platte liest (Read Disturb, Kais Fund). */
export interface LeseRate {
  readonly pfad: string;
  readonly bytes: number | null;
  readonly mtimeMs: number | null;
  readonly atimeMs: number | null;
  readonly mount: string | null;
  /** Mount-Optionen des Einhängepunkts: `noatime` heißt, atime zählt keine Lesevorgänge. */
  readonly mountOptionen: string | null;
  /** Gelesene Bytes je Sekunde; null = die Datei war nicht lesbar, `fehler` nennt den Grund. */
  readonly bytesProSek: number | null;
  readonly fehler: string | null;
}

/**
 * Stand eines Dienstes über die Abzüge hinweg: `seitMs` ist der Anfang des Zustands — den nennt der
 * Host für Units und Container, sonst der erste Abzug, der den Zustand zeigte. `cpuPercent` ist der Anteil
 * zwischen den zwei Abzügen, aus denen die Rechenzeit stammt; nach dem ersten Abzug steht dort null.
 */
export interface NetzDienstStand {
  readonly id: string;
  readonly art: NetzDienstArt;
  readonly name: string;
  readonly status: NetzDienstStatus;
  readonly seitMs: number | null;
  readonly ramBytes: number | null;
  readonly cpuPercent: number | null;
  readonly exitCode: number | null;
  readonly beendetMs: number | null;
}
