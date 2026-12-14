/** P112 T112.86 — injizierte API-/Shell-Ports für devices. */
import type { DevicesClient, DevicesShell } from "./ports.ts";

export type DevicesFrame = { api: DevicesClient; shell: DevicesShell };

let wired: DevicesFrame | null = null;

export function wireDevices(frame: DevicesFrame): void {
  if (wired) throw new Error("devices already wired");
  wired = frame;
}

export function resetDevices(): void {
  wired = null;
}

function requireFrame(): DevicesFrame {
  if (!wired) throw new Error("devices not wired");
  return wired;
}

export function devicesApi(): DevicesClient {
  return requireFrame().api;
}

export function devicesShell(): DevicesShell {
  return requireFrame().shell;
}
