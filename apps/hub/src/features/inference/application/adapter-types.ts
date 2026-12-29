import type { InferencePoolFeld, PoolModellKurz } from "@ancientvoid/contracts";
import type { DeltaBook } from "../domain/prom.ts";
import type { EngineReading } from "../domain/engine.ts";

/**
 * EPIC-P131 T131.7: die Form von Quelle, Adapter und Abruf — ohne Implementierung, damit Adapter
 * und Registry sich nicht gegenseitig importieren (`check:arch` no-circular).
 */

/** Eine Quelle, wie der Tracker sie führt. Der Adapter darf `book` (Zählerbuch) fortschreiben. */
export interface Quelle {
  id: string;
  kind: string;
  label: string;
  url: string;
  apiKeyFile?: string;
  book: DeltaBook | null;
  reading: EngineReading | null;
  sampledAt: string | null;
  status: { ok: true } | { ok: false; error: string };
  /** Abrufe in Folge ohne Antwort des Dienstes — die Warnung kommt zum Wechsel, nicht je Abruf. */
  fehlerSeit: number;
  /** Ein Verbund (Adapter mit `aufloesen`) wird zu vielen Quellen — der Elterneintrag trägt keine Werte. */
  istEltern?: boolean;
  /** Bei einer Tochterquelle: der Elterneintrag und der letzte Listeneintrag des Modells. */
  teil?: { eltern: string; id: string; kurz?: PoolModellKurz };
  /** Zustand und Speicher eines Pool-Modells (P118 teilt das Feld); sonst abwesend. */
  pool?: InferencePoolFeld;
}

/** Ein Abruf mit Schlüssel und Frist schon ausgehandelt: wirft bei Ausfall mit dem Grund. */
export type AdapterHolen = (url: string, accept: string, extra?: Record<string, string>) => Promise<string>;

/** Was `aufloesen` je Modell eines Verbunds meldet — der Listeneintrag trägt Zustand und Speicher. */
export interface QuelleTeil {
  id: string;
  label: string;
  kurz?: PoolModellKurz;
}

export interface EngineAdapter {
  /** Die Art, unter der der Adapter in der Registry steht — gleicher Name wie `kind` der Quelle. */
  readonly art: string;
  /** Liest eine Quelle einmal und liefert die Normalform; fehlende Werte bleiben `null`. */
  lese(quelle: Quelle, hol: AdapterHolen, umgebung: { now(): Date }): Promise<EngineReading>;
  /** Ein Verbund — aus einem Konfigurationseintrag werden je Takt viele Quellen (eine je Modell). */
  aufloesen?(quelle: Quelle, hol: AdapterHolen, umgebung: { now(): Date }): Promise<QuelleTeil[]>;
}

export type AdapterRegistry = Readonly<Record<string, EngineAdapter>>;
