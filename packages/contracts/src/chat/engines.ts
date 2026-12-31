/**
 * ADR-0199: die lokalen Modelle, zwischen denen der Chat umschaltet. Der Hub verwaltet keine Engine: Er liest den Zustand
 * ihrer Dienste, stößt den eingetragenen Befehl an und hält Fragen, solange eine startet.
 */
export type ChatEngineState = "running" | "starting" | "off";

export interface ChatEngine {
  id: string;
  label: string;
  state: ChatEngineState;
  /** Dauer des letzten geglückten Starts; null = noch keiner gemessen, dann nennt niemand eine Zahl. */
  usualMs: number | null;
  /** Welches Modell ein Harness mit dieser Engine wählt (`{"pi": "paiton/q4pide"}`). Fehlt es, folgt das Harness der Engine von selbst. */
  models: Record<string, string>;
}

export interface ChatEnginesView {
  engines: ChatEngine[];
  /** Harnesse, die auf diesen Engines laufen: Ihre Fragen warten, solange eine startet. */
  adapters: string[];
}
