/** P112 T112.84 — injizierte API-/Shell-Ports für commands. */
import type { CommandsClient, CommandsShell, OpenContentRef } from "./ports.ts";

export type CommandsFrame = {
  api: CommandsClient;
  shell: CommandsShell;
};

let wired: CommandsFrame | null = null;

export function wireCommands(frame: CommandsFrame): void {
  if (wired) throw new Error("commands already wired");
  wired = frame;
}

export function resetCommands(): void {
  wired = null;
}

function requireFrame(): CommandsFrame {
  if (!wired) throw new Error("commands not wired");
  return wired;
}

export function commandsApi(): CommandsClient {
  return requireFrame().api;
}

export function commandsShell(): CommandsShell {
  return requireFrame().shell;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().shell.openContent(ref);
}
