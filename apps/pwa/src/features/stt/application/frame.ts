/** P112 T112.95 — injizierte Ports für stt. */
import type { SttModus } from "./mode.ts";
import type { SttEnginePort, SttModePort, SttPastePort, SttReplayStore } from "./ports.ts";

export type SttFrame = {
  engine: SttEnginePort;
  mode: SttModePort<SttModus>;
  paste: SttPastePort;
  replays: SttReplayStore;
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
};

let wired: SttFrame | null = null;

export function wireStt(frame: SttFrame): void {
  if (wired) throw new Error("stt already wired");
  wired = frame;
}

export function resetStt(): void {
  wired = null;
}

export function sttFrame(): SttFrame {
  if (!wired) throw new Error("stt not wired");
  return wired;
}
