import type { StatsSwarmStore } from "../application/ports.ts";

// ADR-0002: eigene Hafen-Form der Flaeche, kein core-Import.
export interface HubSwarm {
  store: StatsSwarmStore;
  ready: Promise<void>;
}
