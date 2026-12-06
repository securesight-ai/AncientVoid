import type { FleetPeerView } from "@ancientvoid/contracts";

export interface FleetPeer extends FleetPeerView {
  token: string;
}

export function peerView(peer: FleetPeer): FleetPeerView {
  return { hostId: peer.hostId, url: peer.url, protocolVersion: peer.protocolVersion, pairedAt: peer.pairedAt };
}
