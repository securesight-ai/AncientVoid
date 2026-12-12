/**
 * Composition der cliamp-Brücke (EPIC-P104, ADR-0147): externe, versionierte
 * Abhängigkeit — ohne cliamp bleibt sie sichtbar aus, nie still. Der Daemon gehört cliamp.
 * EPIC-P112 T112.27: I/O hinter PlayerIo.
 */
import type { HubConfig } from "./config.ts";
import {
  createCliampTransport,
  createPlayerFeature,
  defaultPlayerIo,
  type PlayerBridge,
  type PlayerIo,
} from "../features/player/index.ts";
import type { Startable } from "./lifecycle.ts";

export interface WirePlayerInput {
  config: HubConfig["player"];
  dataDir: string;
  log: (level: string, message: string) => void;
  io?: PlayerIo;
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
  const io = input.io ?? defaultPlayerIo();
  const bridge = createPlayerFeature({
    transport: createCliampTransport(input.config.command, io),
    dataDir: input.dataDir,
    startDaemon: input.config.startDaemon,
    log: input.log,
    io,
  });
  return {
    player: { bridge },
    startup: [{ name: "player", start: () => void bridge.start().catch((err: unknown) => input.log("warn", `player bridge start fehlgeschlagen: ${String(err)}`)) }],
  };
}
