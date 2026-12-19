/** P112 T112.126 — Frame des Moduls git-graph: injizierte Ports. Die Instanz entsteht in `createGitGraphFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { GitGraphApiPort } from "./ports.ts";
export type GitGraphFrame = {
  /** Client des Rechners der Session (null = dieser Hub). */
  apiFor: (hostId: string | null) => GitGraphApiPort;
  /** Öffnet die Datei-Ebene, bevor ein Pfad angesprungen wird. */
  openFiles: () => void;
};
