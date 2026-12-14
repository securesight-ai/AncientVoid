import type { FleetClient } from "./ports.ts";

let client: FleetClient | null = null;

export function wireFleet(next: { api: FleetClient }): void {
  if (client) throw new Error("fleet already wired");
  client = next.api;
}

export function resetFleet(): void {
  client = null;
}

export function fleetApi(): FleetClient {
  if (!client) throw new Error("fleet: API nicht verdrahtet");
  return client;
}
