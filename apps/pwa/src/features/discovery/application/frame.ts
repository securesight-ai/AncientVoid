/** P112 T112.126 — Frame des Moduls discovery: injizierte Ports. Die Instanz entsteht in `createDiscoveryFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { DiscoveryClient, DiscoveryCopyPort } from "./ports.ts";
export type DiscoveryFrame = {
  api: DiscoveryClient;
  copy: DiscoveryCopyPort;
};
