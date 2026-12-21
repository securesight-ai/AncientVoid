/** P112 T112.126 — Frame des Moduls swarm: injizierte Ports. Die Instanz entsteht in `createSwarmFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { SwarmApiPort, SwarmCachePort, SwarmDisplay, SwarmShell } from "./ports.ts";
export type SwarmFrame = {
  api: SwarmApiPort;
  cache: SwarmCachePort;
  shell: SwarmShell;
  /** Port: Anzeigezustand — die Regel besitzt session. */
  display: SwarmDisplay;
};
