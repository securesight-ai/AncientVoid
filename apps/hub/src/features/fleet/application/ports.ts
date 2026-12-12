import type { FleetPeer } from "../domain/peer.ts";

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface FleetDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
}
/** Was fleet von identity braucht: ein Peer-Token unter einer Kennung ausstellen und vorher widerrufen. */
export interface FleetIdentity {
  issue(label: string): { token: string };
  revoke(label: string): unknown;
}
/** Was die Routen von den Geräte-Tokens lesen: Label eines Tokens, Token widerrufen. */
export interface FleetTokens {
  identify(token: string): { label: string } | null;
  revoke(label: string): unknown;
}
export interface FleetApi {
  createInvite(ttlMs?: number, now?: Date): { code: string; expiresAt: string };
  redeem(code: string, homeHostId: string, now?: Date): { token: string } | { error: string };
  savePeer(peer: FleetPeer): void;
  peer(hostId: string): FleetPeer | null;
  peers(): FleetPeer[];
  removePeer(hostId: string): boolean;
}
/** Hub-zu-Hub-JSON über HTTP; die Implementierung (ohne Keep-alive, harte Frist) liegt in infrastructure. */
export type FleetHttpJson = <T = unknown>(
  url: string,
  init?: { method?: string; token?: string; body?: unknown; timeoutMs?: number },
) => Promise<{ status: number; body: T }>;
