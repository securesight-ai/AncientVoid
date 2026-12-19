/** P112 T112.126 — Frame des Moduls stt: injizierte Ports. Die Instanz entsteht in `createSttFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { SttModus } from "./mode.ts";
import type { SttEnginePort, SttModePort, SttPastePort, SttReplayStore } from "./ports.ts";
export type SttFrame = {
  engine: SttEnginePort;
  mode: SttModePort<SttModus>;
  paste: SttPastePort;
  replays: SttReplayStore;
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
};
