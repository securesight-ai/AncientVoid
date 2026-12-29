/**
 * Die Zusammenfassungs-Meldungen der Harnesses — eine Regel für alle Varianten (N2).
 *
 * FreeHand/ACP, Claude, Codex und pi melden Beginn und Ende des Verdichtens unterschiedlich,
 * pi meldet zusätzlich die automatische Variante. Was "läuft / fertig" heißt, entscheidet hier
 * eine Stelle; Hub und Fläche lesen dieselbe Regel, damit keine der beiden eine eigene Variante
 * nachbaut (Vorbild: `context-usage.ts`).
 */
export type CompactionPhase = "start" | "end";

export interface CompactionMeldung {
  /** Der meldende Harness, wie er in der Ereignisart vor dem Punkt steht. */
  harness: string;
  phase: CompactionPhase;
}

const MELDUNG = /^(acp|claude|codex|pi)\.(?:auto_)?compaction_(start|end)$/;

/** Die Meldungsart zerlegen — `null` für alles, was keine Verdichtung meldet. */
export function compactionMeldung(art: unknown): CompactionMeldung | null {
  const treffer = MELDUNG.exec(typeof art === "string" ? art : "");
  if (!treffer) return null;
  return { harness: treffer[1] as string, phase: treffer[2] === "start" ? "start" : "end" };
}

/** Eine gemessene Verdichtung: Dauer in Sekunden, Erfolg, und seit wann sie lief. */
export interface VerdichtungsLauf {
  harness: string;
  model: string;
  seconds: number;
  ok: boolean;
  startedAt: string;
}

/** Die Mitte der letzten Läufe je Harness und Modell — die Grundlage einer Schätzung. */
export interface VerdichtungsMitte {
  /** Der Adapter der Sitzung, wie er in der Sitzungstabelle steht (`pi`, `claude`, …). */
  adapter: string;
  model: string;
  /** Die Mitte der letzten bis zu zehn Läufe, in Sekunden. */
  medianSeconds: number;
  laufen: number;
}

export interface ChatCompactionView {
  /** Wie viele Läufe der Hub für die Grundlagen herangezogen hat. */
  gesamt: number;
  /** Die Mitte je Adapter und Modell — die Fläche entscheidet, ob sie trägt. */
  grundlagen: VerdichtungsMitte[];
}
