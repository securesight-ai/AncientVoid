/** P112 T112.80 — injizierte API-/Copy-Ports für discovery. */
import type { DiscoveryClient, DiscoveryCopyPort } from "./ports.ts";

export type DiscoveryFrame = {
  api: DiscoveryClient;
  copy: DiscoveryCopyPort;
};

let wired: DiscoveryFrame | null = null;

export function wireDiscovery(frame: DiscoveryFrame): void {
  if (wired) throw new Error("discovery already wired");
  wired = frame;
}

export function resetDiscovery(): void {
  wired = null;
}

function requireFrame(): DiscoveryFrame {
  if (!wired) throw new Error("discovery not wired");
  return wired;
}

export function discoveryApi(): DiscoveryClient {
  return requireFrame().api;
}

export function discoveryCopy(): DiscoveryCopyPort {
  return requireFrame().copy;
}
