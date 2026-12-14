/** P112 T112.96 — injizierte Ports für terminal. */
import type { LastSessionPort, TerminalApiPort, TerminalClipboardPort } from "./ports.ts";

export type TerminalFrame = { api: TerminalApiPort; last: LastSessionPort; clipboard: TerminalClipboardPort };

let wired: TerminalFrame | null = null;

export function wireTerminal(frame: TerminalFrame): void {
  if (wired) throw new Error("terminal already wired");
  wired = frame;
}

export function resetTerminal(): void {
  wired = null;
}

export function terminalFrame(): TerminalFrame {
  if (!wired) throw new Error("terminal not wired");
  return wired;
}
