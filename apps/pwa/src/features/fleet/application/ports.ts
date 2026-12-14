/** ADR-0017 — a paired hub (never with its token). */
export interface FleetPeer {
  hostId: string;
  url: string;
  protocolVersion: number;
  pairedAt: string;
}

/** Port: Fleet-HTTP ohne shared/api. */
export interface FleetClient {
  fleetHello: () => Promise<{ hostId: string; protocolVersion: number }>;
  fleetPeers: () => Promise<FleetPeer[]>;
  fleetInvite: () => Promise<{ code: string; expiresAt: string }>;
  fleetAddPeer: (url: string, code: string) => Promise<FleetPeer>;
  fleetRemovePeer: (hostId: string) => Promise<{ ok: boolean }>;
}
