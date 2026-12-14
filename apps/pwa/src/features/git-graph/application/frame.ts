/** P112 T112.94 — injizierte Ports für git-graph. */
import type { GitGraphApiPort } from "./ports.ts";

export type GitGraphFrame = {
  /** Client des Rechners der Session (null = dieser Hub). */
  apiFor: (hostId: string | null) => GitGraphApiPort;
  /** Öffnet die Datei-Ebene, bevor ein Pfad angesprungen wird. */
  openFiles: () => void;
};

let wired: GitGraphFrame | null = null;

export function wireGitGraph(frame: GitGraphFrame): void {
  if (wired) throw new Error("git-graph already wired");
  wired = frame;
}

export function resetGitGraph(): void {
  wired = null;
}

export function gitGraphFrame(): GitGraphFrame {
  if (!wired) throw new Error("git-graph not wired");
  return wired;
}
