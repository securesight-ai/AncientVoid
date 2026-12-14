/** P112 T112.93 — injizierte Ports für mockups. */
import type { MockupsApiPort, MockupsDevicePort, SendPrompt } from "./ports.ts";

export type MockupsFrame = { api: MockupsApiPort; device: MockupsDevicePort; sendPrompt: SendPrompt };

let wired: MockupsFrame | null = null;

export function wireMockups(frame: MockupsFrame): void {
  if (wired) throw new Error("mockups already wired");
  wired = frame;
}

export function resetMockups(): void {
  wired = null;
}

export function mockupsFrame(): MockupsFrame {
  if (!wired) throw new Error("mockups not wired");
  return wired;
}
