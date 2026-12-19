/** P112 T112.126 — Frame des Moduls graph: injizierte Ports. Die Instanz entsteht in `createGraphFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { GalaxyViewStore, GraphApi } from "./ports.ts";
export interface GraphFrame {
  apiFor: (hostId: string | null) => GraphApi;
  views: GalaxyViewStore;
  /** Schalter „Bewegung“ der Einstellungen. */
  motionAllowed: () => boolean;
}
