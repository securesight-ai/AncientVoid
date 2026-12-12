export interface TeamPairingStatus {
  teamId: string;
  state: "idle" | "waiting" | "joined" | "confirmed";
  codeA: string | null;
  peerLabel: string | null;
  peerInstanceId: string | null;
  error: string | null;
  inviteText: string | null;
  configured?: boolean;
}

export interface TeamPeerPin {
  instanceId: string;
  spkiSha256: string;
  state: string;
  pinnedAt: string;
}

export interface TeamClient {
  pairingStatus: () => Promise<TeamPairingStatus>;
  pins: () => Promise<TeamPeerPin[]>;
  invite: (label: string) => Promise<{ teamId: string; inviteText: string }>;
  join: (inviteText: string, label: string) => Promise<TeamPairingStatus>;
  confirmCodeB: (code: string) => Promise<TeamPairingStatus>;
  confirmCodeA: (code: string) => Promise<TeamPairingStatus>;
}
