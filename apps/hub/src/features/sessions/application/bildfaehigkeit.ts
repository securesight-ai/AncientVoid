import { type InferenceFaehigkeiten, bilderDesModells, blindenGrund } from "@ancientvoid/contracts";

/**
 * Bildfähigkeit im Chat: die Engine meldet sie je Modell (PR #2047, `GET /v1/models` →
 * `architecture.input_modalities`). Die Regel selbst liegt in `@ancientvoid/contracts`, damit Hub und
 * Chat-Fläche dieselbe lesen; hier bleibt nur der Griff zur Messung.
 */
export { bilderDesModells } from "@ancientvoid/contracts";

/**
 * Ablehnungsgrund, wenn die Engine das Modell als blind meldet — sonst `null`.
 * Die Messung kommt vom Tempo-Beobachter des Hubs. Fehlt er, meldet die Engine nichts zum Modell
 * oder ist die Messung nicht erreichbar, wird nichts abgelehnt: ungewisst ist kein Verbot.
 */
export async function blindAblehnung(
  faehigkeiten: (() => Promise<InferenceFaehigkeiten>) | undefined,
  modell: string | null | undefined,
): Promise<string | null> {
  if (!modell || !faehigkeiten) return null;
  let gemessen: InferenceFaehigkeiten;
  try {
    gemessen = await faehigkeiten();
  } catch {
    return null;
  }
  return bilderDesModells(gemessen, modell) === "nein" ? blindenGrund(modell) : null;
}
