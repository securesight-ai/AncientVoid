import type { KeyObject } from "node:crypto";

// EPIC-P112 T112.26: node:crypto/fs/net/dns hinter TeamIo (infrastructure).

/** Opaque Node-KeyObject — application importiert nur den Typ. */
export type TeamKey = KeyObject;

/**
 * Hafen für Identitätsdateien, Signaturen, Pins und Adressauflösung —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:*.
 */
export interface TeamIo {
  sha256Hex(data: Uint8Array | string): string;
  sha256Base64Url(data: Uint8Array | string): string;
  signEcdsa(privateKey: TeamKey, payload: Uint8Array): Uint8Array;
  verifyEcdsa(publicKey: TeamKey, payload: Uint8Array, sig: Uint8Array): boolean;
  randomUUID(): string;
  randomBytesBase64Url(byteLength: number): string;
  privateKeyFromPkcs8Der(pkcs8: Uint8Array): TeamKey;
  publicKeyFromSpkiDer(spki: Uint8Array): TeamKey;
  privateKeyFromPem(pem: string | Uint8Array): TeamKey;
  publicKeyFromCertPem(pem: string | Uint8Array): TeamKey;
  exportPrivateKeyPem(key: TeamKey): string;
  exportPublicKeySpkiDer(key: TeamKey): Uint8Array;
  /** SPKI-SHA-256 (hex) aus Peer-Zertifikat-Rohbytes; null wenn unlesbar. */
  peerCertSpkiSha256(certRaw: Uint8Array): string | null;

  existsSync(path: string): boolean;
  mkdirSync(path: string, opts?: { recursive?: boolean; mode?: number }): void;
  chmodSync(path: string, mode: number): void;
  /** Dateimodus (niedrige 12 Bits, inkl. Typbits wie stat.mode). */
  fileMode(path: string): number;
  readFileSync(path: string): Uint8Array;
  readFileSyncUtf8(path: string): string;
  writeFileSync(path: string, data: string | Uint8Array, opts?: { mode?: number }): void;
  renameSync(from: string, to: string): void;

  isIP(host: string): 0 | 4 | 6;
  lookupAll(host: string): Promise<{ address: string; family: number }[]>;
}
