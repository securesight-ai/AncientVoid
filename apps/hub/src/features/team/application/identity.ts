import "reflect-metadata";
import type { KeyObject } from "node:crypto";
import { join } from "node:path";
import { X509CertificateGenerator } from "@peculiar/x509";
import { type TeamIdentity } from "@ancientvoid/contracts";
import { teamIo } from "./io-defaults.ts";

/**
 * EPIC-P83 T83.2 (ADR-0118 §5): Instanzidentität für Team-Links —
 * ECDSA-P-256-Schlüssel, instanceId = SHA-256 über den SPKI (base64url),
 * selbstsigniertes Zertifikat (CN = instanceId, 180 Tage) via @peculiar/x509.
 * Ablage `data/teams/identity/` mit 0600/0700; falsche Rechte sind ein
 * Startfehler (fail loud). Der Schlüssel liegt im Klartext daneben —
 * Codes/Einladungen gibt es nur als Hash, nie in dieser Datei.
 * EPIC-P112 T112.26: crypto/fs hinter TeamIo.
 */

const CERT_DAYS = 180;

export interface TeamIdentityFiles {
  identity: TeamIdentity;
  privateKey: KeyObject;
  publicKey: KeyObject;
}

/** SHA-256 über den SPKI-DER, hex (Pin-Vergleich je Verbindung, ADR-0118 §4). */
export function spkiSha256Hex(publicKey: KeyObject): string {
  return teamIo().sha256Hex(teamIo().exportPublicKeySpkiDer(publicKey));
}

async function generate(filesDir: string): Promise<TeamIdentityFiles> {
  const io = teamIo();
  // WebCrypto-Keypaar, weil @peculiar/x509 WebCrypto-Keys verlangt; für TLS
  // werden Node-KeyObjects daraus abgeleitet.
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const instanceId = io.sha256Base64Url(spki);
  const notBefore = new Date();
  const notAfter = new Date(notBefore.getTime() + CERT_DAYS * 86_400_000);
  const cert = await X509CertificateGenerator.createSelfSigned({
    serialNumber: io.randomUUID().replace(/-/g, ""),
    name: `CN=${instanceId}`,
    notBefore,
    notAfter,
    keys: pair,
    extensions: [],
  });
  const certPem = cert.toString("pem");
  const identity: TeamIdentity = { v: 1, instanceId, certPem, notAfter: notAfter.toISOString(), createdAt: notBefore.toISOString() };
  // Erst Verzeichnis, dann Dateien — Rechte sofort restriktiv setzen.
  io.mkdirSync(filesDir, { recursive: true, mode: 0o700 });
  io.chmodSync(filesDir, 0o700);
  const privateKey = io.privateKeyFromPkcs8Der(pkcs8);
  const publicKey = io.publicKeyFromSpkiDer(spki);
  io.writeFileSync(join(filesDir, "key.pem"), io.exportPrivateKeyPem(privateKey), { mode: 0o600 });
  io.writeFileSync(join(filesDir, "cert.pem"), certPem, { mode: 0o600 });
  io.writeFileSync(join(filesDir, "identity.json"), JSON.stringify(identity), { mode: 0o600 });
  return { identity, privateKey, publicKey };
}
/** Lädt oder erzeugt die Instanzidentität. Falsche Dateirechte oder ein
 * abgelaufenes Zertifikat sind ein Startfehler (ADR-0118 §5; Rotation ist T83.5). */
export async function loadOrCreateTeamIdentity(dataDir: string): Promise<TeamIdentityFiles> {
  const io = teamIo();
  const dir = join(dataDir, "teams", "identity");
  const keyPath = join(dir, "key.pem");
  const certPath = join(dir, "cert.pem");
  const idPath = join(dir, "identity.json");
  if (!io.existsSync(keyPath) || !io.existsSync(certPath) || !io.existsSync(idPath)) {
    return generate(dir);
  }
  // Rechte-Prüfung: Group/Other dürfen weder Verzeichnis noch Schlüssel lesen.
  if ((io.fileMode(dir) & 0o077) !== 0) throw new Error(`Team-Identität: Verzeichnis ${dir} ist zu offen (0${(io.fileMode(dir) & 0o777).toString(8)}); Start verweigert (ADR-0118 §5)`);
  if ((io.fileMode(keyPath) & 0o777) !== 0o600) throw new Error(`Team-Identität: Schlüssel ${keyPath} braucht 0600; Start verweigert (ADR-0118 §5)`);
  const identity = JSON.parse(io.readFileSyncUtf8(idPath)) as TeamIdentity;
  if (new Date(identity.notAfter).getTime() <= Date.now()) {
    throw new Error(`Team-Identität: Zertifikat abgelaufen (${identity.notAfter}); Rotation/Neukopplung nötig (ADR-0118 §10)`);
  }
  const privateKey = io.privateKeyFromPem(io.readFileSync(keyPath));
  const publicKey = io.publicKeyFromCertPem(io.readFileSync(certPath));
  // Konsistenz: instanceId muss zum geladenen Schlüssel passen — sonst ist der
  // Bestand inkonsistent und wir starten nicht blind.
  if (spkiSha256Hex(publicKey) !== Buffer.from(identity.instanceId, "base64url").toString("hex")) {
    throw new Error("Team-Identität: instance.json passt nicht zum Schlüssel; Start verweigert");
  }
  return { identity, privateKey, publicKey };
}
