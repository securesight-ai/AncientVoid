/**
 * EPIC-P112 T112.27 — öffentliche Tür von player (D4).
 * PlayerIo-Defaults (node:* hinter Ports).
 */
import { PlayerBridge } from "./application/bridge.ts";
import type { PlayerApi } from "./application/api.ts";
import { setPlayerIoDefaults } from "./application/io-defaults.ts";
import type { PlayerIo } from "./application/ports.ts";
import { createNodePlayerIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultPlayerIo(): PlayerIo {
  return createNodePlayerIo();
}

setPlayerIoDefaults(defaultPlayerIo());

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface PlayerPorts {
  /** Der cliamp-Transport (externes Programm); ohne ihn bleibt die Brücke aus. */
  transport: PlayerApi["transport"];
  /** Liegeplatz der Bridge-Zustandsdateien. */
  dataDir: string;
  /** Startet der Daemon bei Bedarf selbst (sonst erwartet). */
  startDaemon: boolean;
  /** Sichtbares Protokoll der Brücke (Neustart, Fehlstart). */
  log: (level: string, msg: string) => void;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodePlayerIo()`. */
  io: PlayerIo;
}

export function createPlayerFeature(ports: PlayerPorts): PlayerBridge {
  setPlayerIoDefaults(ports.io);
  return new PlayerBridge({
    transport: ports.transport,
    dataDir: ports.dataDir,
    startDaemon: ports.startDaemon,
    log: ports.log,
    io: ports.io,
  });
}

export { PlayerBridge };
export type { PlayerIo } from "./application/ports.ts";
export type { CliampTransport } from "./application/transport.ts";
export { createCliampTransport } from "./application/transport.ts";
