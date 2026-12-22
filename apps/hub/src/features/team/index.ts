/**
 * EPIC-P112 T112.26 — öffentliche Tür von team (D4).
 * TeamIo als Parameter (node:* hinter Ports).
 */
import { pairingTransport } from "./infrastructure/pairing-server.ts";
import { loadOrCreateTeamIdentity } from "./application/identity.ts";
import { teamListenBindAddress } from "./application/net.ts";
import type { TeamIo } from "./application/ports.ts";
import { createNodeTeamClock, createNodeTeamIo } from "./infrastructure/node-io.ts";
import { startTeamListener, type TeamListener } from "./presentation/team-listener.ts";
import { TeamPairingService } from "./application/pairing-flow.ts";
import { createNodeTeamPins } from "./infrastructure/team-pins.ts";

/** Node-Implementierung des I/O-Ports; die Composition reicht sie durch. */
export function defaultTeamIo(): TeamIo {
  return createNodeTeamIo();
}

export interface TeamListenConfig {
  address: string;
  port: number;
  pairPort: number;
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface TeamFeatureDeps {
  dataDir: string;
  listen: TeamListenConfig | null;
  log: { info(message: string, fields?: Record<string, unknown>): void };
  /** Datei-/Crypto-/Netz-I/O — infrastructure liefert `createNodeTeamIo()`. */
  io: TeamIo;
}

export interface TeamFeature {
  listener: TeamListener | null;
  pairingService: TeamPairingService | undefined;
}

/** D4: genau ein Parameter. */
export async function createTeamFeature(deps: TeamFeatureDeps): Promise<TeamFeature> {
  const teamIdentity = await loadOrCreateTeamIdentity(deps.dataDir, deps.io);
  deps.log.info("team identity ready", { instanceId: teamIdentity.identity.instanceId });
  if (!deps.listen) return { listener: null, pairingService: undefined };
  const { address, port, pairPort } = deps.listen;
  const bindAddress = await teamListenBindAddress(deps.io, address, port);
  const material = {
    identity: teamIdentity.identity,
    privateKey: teamIdentity.privateKey,
    publicKey: teamIdentity.publicKey,
  };
  const listener = await startTeamListener({
    io: deps.io,
    address: bindAddress,
    port,
    material,
    pins: [], // Pins entstehen mit der Kopplung (T83.3); bis dahin weist der Socket jeden ab.
    onLink: () => undefined, // Nachrichtenvektorisierung kommt mit dem Journal (T83.4).
    log: (line) => deps.log.info(`team: ${line}`),
  });
  deps.log.info("team listener bound", { address: bindAddress, port, pairPort });
  const pairingService = new TeamPairingService({
    io: deps.io,
    pins: createNodeTeamPins(deps.dataDir),
    clock: createNodeTeamClock(),
    material,
    pairPort,
    inviteAddress: bindAddress,
    transport: pairingTransport,
  });
  return { listener, pairingService };
}

export type { TeamIo } from "./application/ports.ts";
export type { TeamPairingService } from "./application/pairing-flow.ts";
