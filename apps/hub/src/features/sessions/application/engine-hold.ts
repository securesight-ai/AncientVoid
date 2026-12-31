/**
 * ADR-0199 — was sessions über die lokalen Modelle wissen muss (erfüllt vom Feature `chat`, gebunden in der Composition):
 * Startet gerade eines, und wann ist das vorbei? Welche Modelle es gibt und wie sie starten, weiß sessions nicht.
 */
export interface EngineHold {
  starting(adapter: string): Promise<boolean>;
  settled(): Promise<void>;
}

export const ENGINE_STARTS_DETAIL = "Das Modell startet gerade. Die Nachricht geht danach von selbst los.";
