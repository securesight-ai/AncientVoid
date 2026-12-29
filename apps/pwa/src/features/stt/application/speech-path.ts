import type { SttFrame } from "./frame.ts";
import { grund, waehlePfad, type SttFaehigkeiten, type SttPfad } from "./mode.ts";

/**
 * Die Quelle, die beim nächsten Draufdrücken zum Zug kommt — dieselbe Entscheidung wie das
 * Diktat (ADR-0094), nur ohne Aufnahme und ohne Text. Oberflächen, die vorher Auskunft geben
 * wollen (der Chat-Knopf), fragen genau das, statt die Regel ein zweites Mal zu bauen.
 */
export interface SpeechProbe {
  path: SttPfad;
  /**ehrlicher Grund, wenn kein Weg geht — denselben Satz wie das Diktat */
  grund?: string;
}

export function createSpeechProbe({ engine, mode }: Pick<SttFrame, "engine" | "mode">) {
  return async (): Promise<SpeechProbe> => {
    const can: SttFaehigkeiten = {
      lokalVerfuegbar: (await engine.sttStatus().catch(() => ({ available: false }))).available === true,
      aufnahmeMoeglich: engine.recordingSupported(),
      browserFaehig: engine.speechRecognitionSupported(),
    };
    const modus = mode.liesstModus();
    const path = waehlePfad(modus, can);
    return path === "kein" ? { path, grund: grund(modus, can) } : { path };
  };
}
