/** P112 T112.126 — Frame des Moduls code: injizierte Ports. Die Instanz entsteht in `createCodeFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { CodeApiPort, CodeShell, OpenContentRef } from "./ports.ts";
export type CodeFrame = {
  api: CodeApiPort;
  shell: CodeShell;
  openContent: (ref: OpenContentRef) => boolean;
  /** Läufe, für die der Browser schon aufging; lebt mit der App-Instanz, nicht mit der Kachel (AC-P119-3). */
  autoOpenedRuns: Set<string>;
};
