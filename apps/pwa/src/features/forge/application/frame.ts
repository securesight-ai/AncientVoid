/** P112 T112.126 — Frame des Moduls forge: injizierte Ports. Die Instanz entsteht in `createForgeFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { ForgeApiPort, ForgeShell } from "./ports.ts";
export type ForgeFrame = {
  api: ForgeApiPort;
  shell: ForgeShell;
};
