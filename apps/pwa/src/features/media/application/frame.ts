/** P112 T112.126 — Frame des Moduls media: injizierte Ports. Die Instanz entsteht in `createMediaFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { HandOver, MediaApiPort, PlayerApiPort } from "./ports.ts";
export type MediaFrame = { media: MediaApiPort; player: PlayerApiPort; handOver: HandOver };
