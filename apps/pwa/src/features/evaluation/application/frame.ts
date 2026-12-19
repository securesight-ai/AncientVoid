/** P112 T112.126 — Frame des Moduls evaluation: injizierte Ports. Die Instanz entsteht in `createEvaluationFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { EvaluationClient, EvaluationShell } from "./ports.ts";
export type EvaluationFrame = { api: EvaluationClient; shell: EvaluationShell };
