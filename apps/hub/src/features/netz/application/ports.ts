import type { Punkt } from "../domain/reihe.ts";
import type { LeseBefund, LeseMessung } from "../domain/leserate.ts";
import type { Abzug, LeseRate, Nachtlauf, NetzDienstStand, RaidFehler, Socket, StempelZeile } from "../domain/abzug.ts";

/** Host der Soll-Liste: er steht im Bericht, auch wenn er nicht gemessen wird. */
interface NetzSollHost {
  id: string;
  label: string;
  /** Pfad der Vault-Notiz, die sagt, warum es diesen Host gibt; fehlt in der Soll-Datei, fehlt hier. */
  readonly warumd?: string | undefined;
}

/** Backup der Soll-Liste: der Takt entscheidet, ab wann ein Stempel zu alt ist. */
interface NetzSollBackup {
  id: string;
  host: string;
  taktSec: number;
}

/** Wie ein Soll-Dienst auf seinem Host erkannt wird — mindestens eine Angabe (ADR-0173). */
interface NetzSollPruefung {
  /** Name einer Unit des Systems, mit Endung. */
  readonly unit?: string | undefined;
  /** Name einer Unit des Benutzers, mit Endung. */
  readonly userUnit?: string | undefined;
  /** Lauschender TCP-Port: läuft, wenn etwas auf ihm lauscht. */
  readonly port?: number | undefined;
  /** Name eines Containers: läuft, wenn sein Zustand `running` ist. */
  readonly container?: string | undefined;
}

/** Dienst des Solls: was auf dem Host laufen soll. */
interface NetzSollDienst {
  host: string;
  /** Name in der Soll-Liste; er steht im Alarm und in der Dienste-Liste. */
  name: string;
  /** Beschreibung aus der Soll-Liste: was der Dienst tut. */
  beschreibung: string;
  pruefung: NetzSollPruefung;
}

/**
 * Soll-Liste (ADR-0154): was im Netz sein soll — Daten, nie Code; `stand` ist der Tag der Fassung.
 * Implementierung: infrastructure/datenorte.ts — die Soll-Liste ist der Auszug der Soll-Datei `datenorte.yaml` (T110.6).
 */
export interface NetzSoll {
  stand: string;
  hosts: readonly NetzSollHost[];
  backups: readonly NetzSollBackup[];
  dienste: readonly NetzSollDienst[];
}

/** Messwerte eines Hosts (Implementierung: infrastructure/hostmetrics-messwert.ts). */
interface NetzMesswert {
  host: string;
  label: string;
  /** Meldung des Messdienstes; null = der Host antwortet. */
  error: string | null;
  /** Zeit des letzten Messwerts in ms seit der Epoche; null = noch kein Messwert. */
  ts: number | null;
  disks: readonly { readonly mount: string; readonly usedPercent: number }[];
  /** null = kein Swap oder nicht gemeldet. */
  swapUsedPercent: number | null;
}

/**
 * Verlaufsfenster (ADR-0154): `"woche"` sind sieben Tage in Viertelstunden; `{ vor }` sind 90 Tage
 * in Drei-Stunden-Schritten, nur Fenster, die vor `vor` (ms) enden. Ein Fenster zu lesen kostet,
 * das ältere wird nur gelesen, wenn der Lauf am Rand der Woche beginnt.
 */
export type NetzFenster = "woche" | { readonly vor: number };

/** Ist-Seite der Messwerte und ihrer Verläufe. */
export interface NetzMesswertPort {
  /** Was dieser Port nicht lesen kann (z. B. `peers`); steht als `fehlendeQuellen` im Bericht. */
  readonly fehlendeQuellen: readonly string[];
  /** Gemessene Hosts. */
  hosts(): readonly NetzMesswert[];
  /** Verlauf der Belegung eines Einhängepunkts in Prozent, ältester Punkt zuerst. */
  belegung(host: string, mount: string, fenster: NetzFenster): readonly Punkt[];
  /** Verlauf der Swap-Belegung in Prozent, ältester Punkt zuerst. */
  swap(host: string, fenster: NetzFenster): readonly Punkt[];
}

/** Ist-Seite der Backups: Stempel der letzten erfolgreichen Durchläufe (Implementierung: application/stempel.ts). */
export interface NetzStempelPort {
  /** Was dieser Port nicht lesen kann (z. B. `restic`); steht als `fehlendeQuellen` im Bericht. */
  readonly fehlendeQuellen: readonly string[];
  /** Zeit des letzten Erfolgs in ms seit der Epoche; null = nicht gemeldet. */
  lastOk(host: string, backup: string): number | null;
}

/** Eine Restic-Quelle (EPIC-P110 T110.4): ein festes Kommando aus der Hub-Config, das `restic snapshots --json` liefert. */
export interface NetzResticQuelle {
  /** Kennung des Backups im Soll. */
  readonly id: string;
  readonly host: string;
  /** Kommando samt Argumente, ohne Shell — meist `sudo -n <festes Skript>` über eine Vermittler-Regel (ADR-0139). */
  readonly kommando: readonly string[];
  readonly intervalSec: number;
}

/** Ist-Seite von Restic (Implementierung: infrastructure/restic.ts): der jüngste Snapshot je Quelle. */
export interface NetzResticPort {
  /** Liest sofort und dann im Takt; das Promise ist erfüllt, wenn die erste Lesung jeder Quelle steht. */
  start(): Promise<void>;
  stop(): void;
  /** Liest eine Quelle einmal; wirft nicht. */
  abrufen(id: string): Promise<void>;
  /** `restic`, solange eine Quelle noch kein Ergebnis hat oder ihr letzter Lesefehler nicht behoben ist. */
  readonly fehlendeQuellen: readonly string[];
  /** Zeitpunkt des jüngsten Snapshots in ms; null = kein Snapshot oder nicht gelesen. */
  lastOk(host: string, backup: string): number | null;
}

/**
 * Was die Berichte über den letzten Abzug eines Hosts wissen (ADR-0173). `fehler` null heißt: der Abzug
 * ist aktuell. Sonst nennt es, warum nicht — die Meldung des letzten scheiternden Abzugs, „keine Antwort
 * seit …“ oder „noch kein Abzug“; die Listen zeigen dann, was der letzte gelungene Abzug sah.
 */
export interface NetzHostSicht {
  /** ISO 8601 des letzten gelungenen Abzugs; null = noch keiner. */
  readonly gesammeltUm: string | null;
  readonly fehler: string | null;
  readonly dienste: readonly NetzDienstStand[];
  readonly sockets: readonly Socket[];
  /** Nur die Arrays ohne Redundanz. */
  readonly raid: readonly RaidFehler[];
  /** Die Stempel der Backups, die dieser Host gemeldet hat. */
  readonly stempel: readonly StempelZeile[];
  /** Meldungen der Quellen, die der letzte Abzug nicht lesen konnte. */
  readonly meldungen: readonly string[];
}

/** Stand eines Hosts im Speicher: der letzte gelungene Abzug und was daraus gelesen ist. */
interface NetzHostStand {
  readonly abzug: Abzug;
  /** Wanduhr des Hubs beim Eintragen in ms. */
  readonly ts: number;
  /** Takt der Quelle in Sekunden; er entscheidet, ab wann der Stand als veraltet gilt. */
  readonly intervalSec: number;
  readonly dienste: readonly NetzDienstStand[];
  readonly sockets: readonly Socket[];
  readonly raid: readonly RaidFehler[];
  readonly stempel: readonly StempelZeile[];
}

/**
 * Der Speicher der Abzüge (Implementierung: infrastructure/sqlite-netz-store.ts). Er ist kein Zustand
 * im Sinn von K7: Was er hält, liest der nächste Abzug wieder; verloren ginge höchstens „seit wann“
 * eines Dienstes, und das beginnt dann neu. Ein ausgefallener Host bleibt mit seinem letzten Stand
 * und der Meldung des Ausfalls stehen.
 */
export interface NetzStore {
  stand(host: string): NetzHostStand | null;
  ausfall(host: string): { readonly ts: number; readonly fehler: string } | null;
  /** Schreibt den Abzug eines Hosts: ersetzt den letzten Stand; `seit` eines Dienstes bleibt, solange sein Zustand gleich ist. */
  eintragen(host: string, ts: number, intervalSec: number, abzug: Abzug): void;
  ausfallEintragen(host: string, ts: number, fehler: string): void;
  /** Hosts mit Stand oder Ausfall — in der Reihenfolge des ersten Eintrags. */
  hosts(): readonly string[];
  /** Seit wann ein Soll-Dienst auf seinem Host fehlt; null = er läuft oder das ist nicht notiert. */
  sollFehltSeit(host: string, dienst: string): number | null;
  sollFehltEintragen(host: string, dienst: string, seitMs: number): void;
  sollLaeuftEintragen(host: string, dienst: string): void;
  /** Hält die gelungenen Messungen fest und vergisst, was älter ist als der Verlauf. */
  leseratenEintragen(host: string, ts: number, raten: readonly LeseRate[]): void;
  /** Der Verlauf der Lesegeschwindigkeiten eines Hosts. */
  leseraten(host: string): readonly LeseMessung[];
  /** Die letzte nächtliche Reihe eines Hosts; null = keine aus den letzten drei Tagen. */
  nachtlauf(host: string, seitMs: number): Nachtlauf | null;
}

/** Ein Peer des Fleet, von dem der Home-Hub den Abzug liest (ADR-0017, ADR-0173 §4); die Form teilt er mit dem Fleet. */
export interface NetzPeer {
  readonly hostId: string;
  readonly url: string;
  readonly token: string;
}

/** Die Peers dieses Hubs (Implementierung: fleet). */
export interface NetzPeers {
  peers(): readonly NetzPeer[];
}

/** Der Abzug der Peers, beim Lesen geholt (Implementierung: infrastructure/peer-abzug.ts): der Abzug-Port über alle Hosts. */
export interface NetzPeerWerk {
  readonly abzug: NetzAbzugPort;
  /** Hält den Abzug der Peers frisch: ein frischer kostet nichts, ein veralteter wird geholt — höchstens eine Frist lang. Wirft nicht. */
  abrufen(): Promise<void>;
}

/** Lese-Seite für die Berichte: die Sicht je Host und der Beginn einer Soll-Abweichung (Implementierung: application/sicht.ts). */
export interface NetzAbzugPort {
  hosts(): readonly string[];
  host(host: string): NetzHostSicht;
  sollFehltSeit(host: string, dienst: string): number | null;
  /** Große Dateien, die dauerhaft langsam lesen (Read Disturb). */
  leseBefunde(host: string): readonly LeseBefund[];
  /** Die letzte nächtliche Reihe; null = keine oder veraltet. */
  nacht(host: string): Nachtlauf | null;
}

/** Die Reihen, die die Sonde lesen kann — die geschlossene Menge aus `scripts/netz-probe.sh`. */
export type NetzAuftrag = "abzug" | "nacht" | "leserate";

/**
 * Woher der Abzug eines Hosts kommt: der Hub selbst lässt die Sonde laufen — auf dem eigenen Host, oder
 * per SSH mit eigenem Schlüssel auf einem Host ohne Hub (ADR-0117 §7). `abrufen` liefert den gelesenen
 * Abzug der gewünschten Reihe und wirft mit lesbarem Grund, wenn der Host nicht antwortet.
 */
export interface NetzQuelle {
  readonly id: string;
  readonly label: string;
  readonly art: "hub" | "ssh";
  /** Takt der laufenden Abzüge in Sekunden. */
  readonly intervalSec: number;
  abrufen(auftrag: NetzAuftrag): Promise<Abzug>;
}
