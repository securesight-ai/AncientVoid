/** Häfen der eigenen Spracherkennung (ADR-0195): Platte und Netz auf der einen Seite, der laufende Prozess auf der anderen. */
import type { SttEngineProblem } from "@ancientvoid/contracts";
import type { EnginePlan } from "../domain/engine-catalog.ts";

export interface InstalledEngine {
  version: string;
  label: string;
  small: boolean;
  /** Absolute Pfade. */
  program: string;
  model: string;
  projector: string;
}

/** Ein Fehler, dessen Grund die Oberfläche in Worte fasst. */
export class EngineError extends Error {
  readonly problem: SttEngineProblem;
  constructor(problem: SttEngineProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

export interface EngineFiles {
  installed(): InstalledEngine | null;
  /** Soll die Erkennung da sein? Bleibt über Neustarts: Ein abgebrochener Download geht dann von selbst weiter. */
  wanted(): boolean;
  setWanted(wanted: boolean): void;
  /** Schon geladene Bytes dieses Plans. */
  doneBytes(plan: EnginePlan): number;
  install(plan: EnginePlan, version: string, signal: AbortSignal, progress: (doneBytes: number) => void): Promise<InstalledEngine>;
  remove(): Promise<void>;
}

export interface EngineProcess {
  /** Startet bei Bedarf; stürzt der Dienst ab, startet er einmal neu und die Frage wird wiederholt. */
  recognise(engine: InstalledEngine, wav: Uint8Array<ArrayBuffer>, language: string): Promise<string>;
  /** Schon einmal laden, damit das erste Wort nicht wartet. */
  warm(engine: InstalledEngine): void;
  stop(): Promise<void>;
}
