/** P112 T112.126 — Frame des Moduls devices: injizierte Ports. Die Instanz entsteht in `createDevicesFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { DevicesClient, DevicesShell } from "./ports.ts";
export type DevicesFrame = { api: DevicesClient; shell: DevicesShell };
