/**
 * Composition der cliamp-Brücke (EPIC-P104, ADR-0147): externe, versionierte
 * Abhängigkeit — ohne cliamp bleibt sie sichtbar aus, nie still. Der Daemon gehört cliamp.
 */
import type { HubConfig } from "@ancientvoid/core";
import { createPlayerFeature } from "../features/player/index.ts";
import { createCliampTransport } from "../features/player/application/api.ts";
import type { PlayerBridge } from "../features/player/application/api.ts";
import type { Startable } from "./lifecycle.ts";

export interface WirePlayerInput {
  config: HubConfig["player"];
  dataDir: string;
  log: (level: string, message: string) => void;
}

export interface PlayerComposition {
  /** Für createHubApp — fehlt es, gibt es keine Player-Routen. */
  player?: { bridge: PlayerBridge };
  /** Start nach dem „listening“: ein Fehlstart der Brücke wird gemeldet, er hält den Hub nicht auf. */
  startup: Startable[];
}

/** Composition Root: bindet den Transport an die Brücke. */
export function wirePlayer(input: WirePlayerInput): PlayerComposition {
  if (!input.config.enabled) return { startup: [] };
  const bridge = createPlayerFeature({
    transport: createCliampTransport(input.config.command),
    dataDir: input.dataDir,
    startDaemon: input.config.startDaemon,
    log: input.log,
  });
  return {
    player: { bridge },
    startup: [{ name: "player", start: () => void bridge.start().catch((err: unknown) => input.log("warn", `player bridge start fehlgeschlagen: ${String(err)}`)) }],
  };
}
