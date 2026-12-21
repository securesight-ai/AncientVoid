/**
 * EPIC-P112 T112.26 — hier und nur hier spricht team mit
 * node:crypto, node:fs, node:net und node:dns.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
  X509Certificate,
} from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { TeamClock, TeamIo, TeamKey } from "../application/ports.ts";

function asBuffer(data: Uint8Array | string): Buffer {
  return typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
}

export function createNodeTeamIo(): TeamIo {
  return {
    sha256Hex: (data) => createHash("sha256").update(asBuffer(data)).digest("hex"),
    sha256Base64Url: (data) => createHash("sha256").update(asBuffer(data)).digest("base64url"),
    signEcdsa: (privateKey, payload) => new Uint8Array(cryptoSign(null, Buffer.from(payload), privateKey)),
    verifyEcdsa: (publicKey, payload, sig) => {
      try {
        return cryptoVerify(null, Buffer.from(payload), publicKey, Buffer.from(sig));
      } catch {
        return false;
      }
    },
    randomUUID,
    randomBytesBase64Url: (byteLength) => randomBytes(byteLength).toString("base64url"),
    privateKeyFromPkcs8Der: (pkcs8) => createPrivateKey({ key: Buffer.from(pkcs8), format: "der", type: "pkcs8" }),
    publicKeyFromSpkiDer: (spki) => createPublicKey({ key: Buffer.from(spki), format: "der", type: "spki" }),
    privateKeyFromPem: (pem) => createPrivateKey(asBuffer(pem)),
    publicKeyFromCertPem: (pem) => createPublicKey(asBuffer(pem)),
    exportPrivateKeyPem: (key: TeamKey) => {
      const out = key.export({ type: "pkcs8", format: "pem" });
      return typeof out === "string" ? out : Buffer.from(out).toString("utf8");
    },
    exportPublicKeySpkiDer: (key: TeamKey) => new Uint8Array(key.export({ type: "spki", format: "der" }) as Buffer),
    peerCertSpkiSha256: (certRaw) => {
      try {
        const x = new X509Certificate(Buffer.from(certRaw));
        return createHash("sha256").update(x.publicKey.export({ type: "spki", format: "der" })).digest("hex");
      } catch {
        return null;
      }
    },
    existsSync,
    mkdirSync: (path, opts) => {
      mkdirSync(path, opts);
    },
    chmodSync,
    fileMode: (path) => statSync(path).mode,
    readFileSync: (path) => new Uint8Array(readFileSync(path)),
    readFileSyncUtf8: (path) => readFileSync(path, "utf8"),
    writeFileSync: (path, data, opts) => {
      writeFileSync(path, data, opts);
    },
    renameSync,
    isIP: (host) => {
      const kind = isIP(host);
      return kind === 4 || kind === 6 ? kind : 0;
    },
    lookupAll: (host) => lookup(host, { all: true, verbatim: true }),
  };
}

export function createNodeTeamClock(): TeamClock {
  return { now: Date.now, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };
}
