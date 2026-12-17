import type { Punkt } from "../domain/reihe.ts";

/** Host der Soll-Liste: er steht im Bericht, auch wenn er nicht gemessen wird. */
interface NetzSollHost {
  id: string;
  label: string;
}

/** Backup der Soll-Liste: der Takt entscheidet, ab wann ein Stempel zu alt ist. */
interface NetzSollBackup {
  id: string;
  host: string;
  taktSec: number;
}

/**
 * Soll-Liste (ADR-0154): was im Netz sein soll — Daten, nie Code; `stand` ist der Tag der Fassung.
 * Implementierung: infrastructure/soll.ts (bis T110.6 eine Datei im Paket, danach `datenorte.yaml`).
 */
export interface NetzSoll {
  stand: string;
  hosts: readonly NetzSollHost[];
  backups: readonly NetzSollBackup[];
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

/** Ist-Seite der Backups: Stempel der letzten erfolgreichen Durchläufe. */
export interface NetzStempelPort {
  /** Zeit in ms seit der Epoche; null = nicht gemeldet. */
  lastOk(host: string, backup: string): number | null;
}
