/** P112 T112.126 — Frame des Moduls terminal: injizierte Ports. Die Instanz entsteht in `createTerminalFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { LastSessionPort, TerminalApiPort, TerminalClipboardPort } from "./ports.ts";
export type TerminalFrame = { api: TerminalApiPort; last: LastSessionPort; clipboard: TerminalClipboardPort; /** Projektbaum neben dem Terminal öffnen. */ openFiles: () => void };
