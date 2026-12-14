/** P112 T112.82 — injizierte API-/Shell-Ports für forge. */
import type { ForgeApiPort, ForgeShell } from "./ports.ts";

export type ForgeFrame = {
  api: ForgeApiPort;
  shell: ForgeShell;
};

let wired: ForgeFrame | null = null;

export function wireForge(frame: ForgeFrame): void {
  if (wired) throw new Error("forge already wired");
  wired = frame;
}

export function resetForge(): void {
  wired = null;
}

function requireFrame(): ForgeFrame {
  if (!wired) throw new Error("forge not wired");
  return wired;
}

export function forgeApi(): ForgeApiPort {
  return requireFrame().api;
}

export function forgeShell(): ForgeShell {
  return requireFrame().shell;
}
