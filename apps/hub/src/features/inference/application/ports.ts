/**
 * EPIC-P106 T106.51 — Ports des Features `inference`: nur das, was die Routen brauchen.
 * Gebunden werden sie in `composition/inference.ts` (ADR-0146).
 */
import type { InferenceModelView } from "@ancientvoid/contracts";
import type { Pforte } from "./pforte.ts";
import type { InferenceTracker } from "./tracker.ts";

/** Die manuell gebundene Modell-Anbindung (config-Tabelle) — lesen und schreiben. */
export interface InferenceSettings {
  inferenceModelView(): InferenceModelView;
  set(key: string, value: string | null): void;
}

/** Was die Routen vom Tracker lesen. */
export type InferenceSources = Pick<InferenceTracker, "sources" | "snapshot" | "faehigkeiten">;

/** Was die Routen von der Pforte lesen (Pfortenlage). */
export type InferenceGateView = Pick<Pforte, "abgedeckte" | "zustand">;

/** Bearer-Schlüssel aus einer Dateireferenz (ADR-0011); `null`, wenn leer oder unlesbar. */
export type InferenceKeyReader = (file: string | null) => Promise<string | null>;
