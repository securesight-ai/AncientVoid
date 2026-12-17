import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { HubDatabase } from "../../../src/composition/db.ts";
import { WebAuthnStore } from "../../../src/features/identity/infrastructure/webauthn-store.ts";

/** ADR-0150: ein Passkey je Geräte-Token und Adresse — die Dauerform trägt die rpId. */
describe("WebAuthnStore je rpId (ADR-0150)", () => {
  const nachweis = (deviceLabel: string, rpId: string) => ({
    deviceLabel,
    rpId,
    credentialId: `cred-${rpId}`,
    publicKey: "cHVibGlj",
    counter: 0,
  });

  it("dieselbe Geräte-Marke hat je Adresse einen eigenen Nachweis; Zähler und Ersatz treffen die richtige Zeile", () => {
    const store = new WebAuthnStore(new HubDatabase(":memory:"));
    store.saveCredential(nachweis("pixel", "a.example.org"));
    store.saveCredential(nachweis("pixel", "b.example.org"));
    expect(store.getCredential("pixel", "a.example.org")?.credentialId).toBe("cred-a.example.org");
    expect(store.getCredential("pixel", "b.example.org")?.credentialId).toBe("cred-b.example.org");
    expect(store.getCredential("pixel", "c.example.org")).toBeUndefined();
    expect(store.getCredential("tablet", "a.example.org")).toBeUndefined();

    store.updateCounter("pixel", "b.example.org", 7);
    expect(store.getCredential("pixel", "b.example.org")?.counter).toBe(7);
    expect(store.getCredential("pixel", "a.example.org")?.counter).toBe(0);

    store.saveCredential({ ...nachweis("pixel", "b.example.org"), credentialId: "cred-neu" });
    expect(store.getCredential("pixel", "b.example.org")).toMatchObject({ credentialId: "cred-neu", counter: 0 });
    expect(store.getCredential("pixel", "a.example.org")?.credentialId).toBe("cred-a.example.org");
  });

  it("eine Bestands-DB (ein Passkey je Gerät) zieht ohne Verlust hoch und gehört nach dem Start zur bisherigen rpId", () => {
    const dir = mkdtempSync(join(tmpdir(), "av-webauthn-alt-"));
    const path = join(dir, "hub.db");
    try {
      // Stand vor der Mehradressen-Unterstützung: eine Zeile je Gerät, ohne rpId.
      const alt = new DatabaseSync(path);
      alt.exec(`CREATE TABLE webauthn_credentials (
        device_label TEXT PRIMARY KEY, credential_id TEXT NOT NULL, public_key TEXT NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
      );
      INSERT INTO webauthn_credentials VALUES ('pixel', 'cred-alt', 'cHVibGlj', 3, '2026-11-01T00:00:00.000Z');`);
      alt.close();

      const store = new WebAuthnStore(new HubDatabase(path));
      expect(store.getCredential("pixel", "hub.tail1234.ts.net")).toBeUndefined();
      store.adoptLegacyRelyingParty("hub.tail1234.ts.net");
      expect(store.getCredential("pixel", "hub.tail1234.ts.net")).toEqual({
        deviceLabel: "pixel",
        rpId: "hub.tail1234.ts.net",
        credentialId: "cred-alt",
        publicKey: "cHVibGlj",
        counter: 3,
        createdAt: "2026-11-01T00:00:00.000Z",
      });
      // Ein Passkey auf der zweiten Adresse lässt den ersten unberührt.
      store.saveCredential(nachweis("pixel", "hub.example.org"));
      expect(store.getCredential("pixel", "hub.tail1234.ts.net")?.credentialId).toBe("cred-alt");
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
