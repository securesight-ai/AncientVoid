import type { TeamInviteData, TeamJoinProfile, TeamPairingError } from "@ancientvoid/contracts";
import type { PairingWindow } from "./pairing.ts";
import type { TeamTlsMaterial } from "./link.ts";
import type { TeamIo } from "./ports.ts";

/** Offene Kopplungsverbindung — nur, was der Dienst braucht (die TLS-Socket-Form liegt in infrastructure). */
export interface PairingSocket {
  readonly destroyed: boolean;
  destroy(): unknown;
}

export interface PairingServerHandle {
  port: number;
  close(): Promise<void>;
}

type PairingJoinResult =
  | { ok: true; codes: { codeA: string; codeB: string }; socket: PairingSocket }
  | { ok: false; error: TeamPairingError };

/** Netz-Seite der Kopplung (TLS) — presentation bekommt sie injiziert. */
export interface PairingTransport {
  startPairingServer(opts: {
    io: TeamIo;
    port: number;
    material: TeamTlsMaterial;
    window: PairingWindow;
    ownSpkiSha256: string;
    onJoined: (outcome: { codes: { codeA: string; codeB: string }; profile: TeamJoinProfile; socket: PairingSocket }) => void;
    onBConfirmed?: () => void;
    log?: (line: string) => void;
  }): Promise<PairingServerHandle>;
  joinOverPairing(opts: {
    invite: TeamInviteData;
    material: TeamTlsMaterial;
    label: string;
    ownSpkiSha256: string;
    ownInstanceId: string;
    timeoutMs?: number;
  }): Promise<PairingJoinResult>;
  sendPairingConfirm(socket: PairingSocket): Promise<void>;
}
