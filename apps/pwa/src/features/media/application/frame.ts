/** P112 T112.91 — injizierte Ports für media. */
import type { HandOver, MediaApiPort, PlayerApiPort } from "./ports.ts";

export type MediaFrame = { media: MediaApiPort; player: PlayerApiPort; handOver: HandOver };

let wired: MediaFrame | null = null;

export function wireMedia(frame: MediaFrame): void {
  if (wired) throw new Error("media already wired");
  wired = frame;
}

export function resetMedia(): void {
  wired = null;
}

export function mediaFrame(): MediaFrame {
  if (!wired) throw new Error("media not wired");
  return wired;
}
