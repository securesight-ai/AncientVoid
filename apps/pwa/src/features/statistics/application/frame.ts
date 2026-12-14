import type { ComponentChildren } from "preact";
import type { StatisticsApi, StatisticsStore } from "./ports.ts";

export interface StatisticsFrame {
  api: StatisticsApi;
  store: StatisticsStore;
  /** Adressen der Reiter (gehören dem Router der App). */
  hashes: { statistik: string; hosts: string; metriken: string; inferenz: string; evaluation: string };
  /** T112.70: Evaluation ohne Feature→Feature-Import. */
  evaluationTab: () => ComponentChildren;
  /** Text als Datei anbieten. */
  download: (name: string, text: string, type: string) => void;
}

let frame: StatisticsFrame | null = null;

export function wireStatistics(next: StatisticsFrame): void {
  frame = next;
}

export function resetStatistics(): void {
  frame = null;
}

export function statisticsFrame(): StatisticsFrame {
  if (!frame) throw new Error("Statistik-Feature ist nicht verdrahtet");
  return frame;
}
