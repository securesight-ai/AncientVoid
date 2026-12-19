/** P112 T112.126 — Frame des Moduls statistics: injizierte Ports. Die Instanz entsteht in `createStatisticsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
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
