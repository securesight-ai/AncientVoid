import type { PlayerBridgeDeps } from "./bridge.ts";
import type { CliampTransport } from "./transport.ts";

export { PlayerBridge } from "./bridge.ts";
export { createCliampTransport } from "./transport.ts";
export type { CliampTransport } from "./transport.ts";

/**
 * EPIC-P106 T106.77: öffentliche Fläche der cliamp-Brücke (P104, ADR-0147).
 * Die Brücke ist die Fläche — sie wird von der Composition gestartet und von den
 * Routen nur befragt.
 */
export interface PlayerApi extends PlayerBridgeDeps {
  transport: CliampTransport;
}
