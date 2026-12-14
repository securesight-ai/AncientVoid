/** P112 T112.85 — injizierte API-/Cache-/Shell-Ports für swarm. */
import type { SwarmApiPort, SwarmCachePort, SwarmShell } from "./ports.ts";

export type SwarmFrame = {
  api: SwarmApiPort;
  cache: SwarmCachePort;
  shell: SwarmShell;
};

let wired: SwarmFrame | null = null;

export function wireSwarm(frame: SwarmFrame): void {
  if (wired) throw new Error("swarm already wired");
  wired = frame;
}

export function resetSwarm(): void {
  wired = null;
}

function requireFrame(): SwarmFrame {
  if (!wired) throw new Error("swarm not wired");
  return wired;
}

export function swarmApi(): SwarmApiPort {
  return requireFrame().api;
}

export function swarmCache(): SwarmCachePort {
  return requireFrame().cache;
}

export function swarmShell(): SwarmShell {
  return requireFrame().shell;
}
