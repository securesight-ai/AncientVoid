/** P112 T112.126 — Frame des Moduls fleet: injizierte Ports. Die Instanz entsteht in `createFleetFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { FleetClient } from "./ports.ts";
export type FleetFrame = { api: FleetClient };
