/** EPIC-P106 T106.77: öffentliche Tür des player-Features — nur für Hub-Komposition und Routen. */
import { PlayerBridge } from "./application/bridge.ts";
import type { PlayerApi } from "./application/api.ts";

export type { PlayerBridge } from "./application/bridge.ts";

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
}

export function createPlayerFeature(ports: PlayerPorts): PlayerBridge {
  return new PlayerBridge({
    transport: ports.transport,
    dataDir: ports.dataDir,
    startDaemon: ports.startDaemon,
    log: ports.log,
  });
}
