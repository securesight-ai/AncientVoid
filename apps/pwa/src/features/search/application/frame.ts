/** P112 T112.126 — Frame des Moduls search: injizierte Ports. Die Instanz entsteht in `createSearchFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { SearchApiPort, SearchShell } from "./ports.ts";
export type SearchFrame = { api: SearchApiPort; shell: SearchShell };
