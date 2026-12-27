// ADR-0150: Die WebAuthn-Zeremonien je Zugangsweg, mit einem Software-Authenticator (ES256, attestation "none")
// direkt gegen createWebAuthnRoutes. Belegt, dass ein Passkey nur über den Weg gilt, für den er erstellt wurde.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { HubDatabase } from "../../../src/composition/db.ts";
import type { RelyingParty } from "../../../src/features/identity/application/api.ts";
import { relyingPartiesFrom } from "../../../src/features/identity/domain/relying-party.ts";
import { WebAuthnStore } from "../../../src/features/identity/infrastructure/webauthn-store.ts";
import { createWebAuthnRoutes } from "../../../src/features/identity/presentation/webauthn.ts";
import { responseFingerprint } from "../../../src/features/identity/infrastructure/fingerprint.ts";

type CborWert = number | string | Buffer | Map<CborWert, CborWert>;

// CBOR nach RFC 8949 Abschnitt 4.2.1: Kopf = major in den oberen drei Bits, Länge bzw. Wert dahinter.
function cborKopf(major: number, wert: number): Buffer {
  if (wert < 24) return Buffer.from([(major << 5) | wert]);
  if (wert < 256) return Buffer.from([(major << 5) | 24, wert]);
  const kopf = Buffer.alloc(3);
  kopf[0] = (major << 5) | 25;
  kopf.writeUInt16BE(wert, 1);
  return kopf;
}

function cbor(wert: CborWert): Buffer {
  if (typeof wert === "number") return wert >= 0 ? cborKopf(0, wert) : cborKopf(1, -1 - wert);
  if (typeof wert === "string") {
    const utf8 = Buffer.from(wert, "utf8");
    return Buffer.concat([cborKopf(3, utf8.length), utf8]);
  }
  if (Buffer.isBuffer(wert)) return Buffer.concat([cborKopf(2, wert.length), wert]);
  const eintraege = [...wert.entries()];
  return Buffer.concat([cborKopf(5, eintraege.length), ...eintraege.flatMap(([k, v]) => [cbor(k), cbor(v)])]);
}

const b64u = (b: Buffer) => b.toString("base64url");
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** Ein Passkey, gebunden an rpId und Origin; signiert nur mit seinem eigenen Schlüssel. */
interface Passkey {
  credentialId: string;
  registration(challenge: string): RegistrationResponseJSON;
  assertion(challenge: string, behauptet?: RelyingParty): AuthenticationResponseJSON;
}

function authenticator(rpId: string, origin: string): Passkey {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const credId = randomBytes(32);
  // COSE_Key: kty 2 (EC2), alg -7 (ES256), crv 1 (P-256), x, y.
  const cose = cbor(new Map<CborWert, CborWert>([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(jwk.x!, "base64url")],
    [-3, Buffer.from(jwk.y!, "base64url")],
  ]));
  let zaehler = 0;
  const clientData = (typ: string, challenge: string, originDerSeite: string) =>
    Buffer.from(JSON.stringify({ type: typ, challenge, origin: originDerSeite, crossOrigin: false }));

  return {
    credentialId: b64u(credId),
    registration(challenge) {
      zaehler += 1;
      // Flags 0x45: user present, user verified, attested credential data; AAGUID leer (attestation "none").
      const authData = Buffer.concat([
        createHash("sha256").update(rpId).digest(),
        Buffer.from([0x45]),
        u32(zaehler),
        randomBytes(16),
        Buffer.from([0, credId.length]),
        credId,
        cose,
      ]);
      const attestationObject = cbor(new Map<CborWert, CborWert>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
      return {
        id: b64u(credId),
        rawId: b64u(credId),
        response: { clientDataJSON: b64u(clientData("webauthn.create", challenge, origin)), attestationObject: b64u(attestationObject) },
        type: "public-key",
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
      };
    },
    assertion(challenge, behauptet) {
      zaehler += 1;
      // Flags 0x05: user present, user verified.
      const authData = Buffer.concat([createHash("sha256").update(behauptet?.rpId ?? rpId).digest(), Buffer.from([0x05]), u32(zaehler)]);
      // Signiert wird über die Bytes von clientDataJSON; die Antwort trägt sie base64url-codiert.
      const clientDataJSON = clientData("webauthn.get", challenge, behauptet?.origin ?? origin);
      const sig = sign("sha256", Buffer.concat([authData, createHash("sha256").update(clientDataJSON).digest()]), privateKey);
      const cdjB64u = b64u(clientDataJSON);
      return {
        id: b64u(credId),
        rawId: b64u(credId),
        response: { clientDataJSON: cdjB64u, authenticatorData: b64u(authData), signature: b64u(sig) },
        type: "public-key",
        clientExtensionResults: {},
      };
    },
  };
}

const A: RelyingParty = { rpId: "hub.tail1234.ts.net", origin: "https://hub.tail1234.ts.net" };
const B: RelyingParty = { rpId: "hub.example.org", origin: "https://hub.example.org:7443" };
const GERAET = "pixel";

function aufbau() {
  const cfg = relyingPartiesFrom({ rpName: "test", ...A, accessPaths: [{ network: "netbird", url: B.origin }] });
  const store = new WebAuthnStore(new HubDatabase(":memory:"));
  const routes = createWebAuthnRoutes(store, cfg, responseFingerprint);
  const passkeyA = authenticator(A.rpId, A.origin);
  const passkeyB = authenticator(B.rpId, B.origin);
  const registrieren = async (rp: RelyingParty, passkey: Passkey) => {
    const options = await routes.registerOptions(GERAET, rp);
    return routes.registerVerify(GERAET, rp, passkey.registration(options.challenge));
  };
  const assertion = async (rp: RelyingParty, passkey: Passkey, behauptet?: RelyingParty) => {
    // Die Challenge ist je Gerät gespeichert, nicht je Weg; Options von `rp` gehören zur geprüften Assertion.
    const erg = await routes.assertOptions(GERAET, rp);
    if (!erg.ok) throw new Error(erg.detail);
    const options = erg.options as { challenge: string }; // Rückgabetyp der Route ist `unknown`
    return passkey.assertion(options.challenge, behauptet);
  };
  return { store, routes, passkeyA, passkeyB, registrieren, assertion };
}

/** Beide Wege registriert — der Zustand, in dem alle Prüfungen außer der Registrierung laufen. */
async function mitBeidenPasskeys() {
  const welt = aufbau();
  expect(await welt.registrieren(A, welt.passkeyA)).toEqual({ ok: true });
  expect(await welt.registrieren(B, welt.passkeyB)).toEqual({ ok: true });
  return welt;
}

describe("WebAuthn-Zeremonie je Zugangsweg (ADR-0150)", () => {
  it("Registrierung über Weg A und über Weg B gelingt und hinterlässt je Weg einen eigenen Nachweis im Store", async () => {
    const { store, registrieren, passkeyA, passkeyB } = aufbau();
    expect(await registrieren(A, passkeyA)).toEqual({ ok: true });
    expect(await registrieren(B, passkeyB)).toEqual({ ok: true });
    expect(store.getCredential(GERAET, A.rpId)?.credentialId).toBe(passkeyA.credentialId);
    expect(store.getCredential(GERAET, B.rpId)?.credentialId).toBe(passkeyB.credentialId);
    expect(passkeyA.credentialId).not.toBe(passkeyB.credentialId);
  });

  it("Assertion A über Weg A und Assertion B über Weg B werden angenommen und liefern einen Fingerprint", async () => {
    const { routes, passkeyA, passkeyB, assertion } = await mitBeidenPasskeys();
    for (const [rp, passkey] of [
      [A, passkeyA],
      [B, passkeyB],
    ] as const) {
      const erg = await routes.assertVerify(GERAET, rp, await assertion(rp, passkey));
      expect(erg.ok).toBe(true);
      if (erg.ok) expect(erg.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("Kreuzgebrauch abgelehnt: Options von Weg B, mit dem A-Passkey erzeugte Assertion, über B geprüft", async () => {
    const { routes, passkeyA, assertion } = await mitBeidenPasskeys();
    expect(await routes.assertVerify(GERAET, B, await assertion(B, passkeyA))).toEqual({ ok: false, detail: expect.any(String) });
  });

  it("Kreuzgebrauch abgelehnt: Options von Weg A, mit dem B-Passkey erzeugte Assertion, über A geprüft", async () => {
    const { routes, passkeyB, assertion } = await mitBeidenPasskeys();
    expect(await routes.assertVerify(GERAET, A, await assertion(A, passkeyB))).toEqual({ ok: false, detail: expect.any(String) });
  });

  it("Schlüsseltausch abgelehnt: Assertion behauptet rpId/Origin von B, ist aber mit dem Schlüssel des A-Passkeys signiert, über B", async () => {
    const { routes, passkeyA, assertion } = await mitBeidenPasskeys();
    expect(await routes.assertVerify(GERAET, B, await assertion(B, passkeyA, B))).toEqual({ ok: false, detail: expect.any(String) });
  });

  it("Schlüsseltausch abgelehnt: Assertion behauptet rpId/Origin von A, ist aber mit dem Schlüssel des B-Passkeys signiert, über A", async () => {
    const { routes, passkeyB, assertion } = await mitBeidenPasskeys();
    expect(await routes.assertVerify(GERAET, A, await assertion(A, passkeyB, A))).toEqual({ ok: false, detail: expect.any(String) });
  });

  it("Dieselbe Assertion wird kein zweites Mal angenommen (Replay)", async () => {
    const { routes, passkeyA, assertion } = await mitBeidenPasskeys();
    const einmal = await assertion(A, passkeyA);
    expect((await routes.assertVerify(GERAET, A, einmal)).ok).toBe(true);
    expect((await routes.assertVerify(GERAET, A, einmal)).ok).toBe(false);
  });

  it("Gerät ohne Passkey bekommt auf beiden Wegen keine Assertions-Optionen", async () => {
    const { routes } = aufbau();
    for (const rp of [A, B]) {
      // BUG-0483: der Grund ist maschinenlesbar (`code`), damit die Oberfläche ihn übersetzt und den nächsten Schritt nennt.
      await expect(routes.assertOptions("tablet", rp)).resolves.toEqual({ ok: false, code: "passkey_missing", detail: "no passkey registered for this device" });
    }
  });
});
