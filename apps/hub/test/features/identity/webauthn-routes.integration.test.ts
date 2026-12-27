// ADR-0150: Der Hub kennt mehrere Zugangsweg (je Adresse eine Relying-Party) — über HTTP geprüft, an
// derselben Naht wie die PWA: `createHubApp` + `inject`. Echte Zeremonien braucht hier kein Test: Options-
// Erzeugung, Passkey-Auswahl und Ablehnung fremder Adressen hängen allein vom Origin der Anfrage ab.
import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { wireIdentity, wireWebAuthn } from "../../../src/composition/identity.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/** Hub mit bisheriger Einzeladresse (`http://localhost`) und einem zweiten Zugangsweg. */
async function buildApp() {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-webauthn-wege-"));
  const db = new HubDatabase(":memory:");
  const identity = wireIdentity(db);
  const sessions = createSessionManager({ db: db, events: new EventStore(dir), adapters: new AdapterRegistry(), workers: new ProcessRunner() });
  const webauthn = wireWebAuthn(identity.webauthn, { rpId: "localhost", rpName: "AncientVoid test", origin: "http://localhost" }, [
    { network: "netbird", url: "https://hub.example.org:7443" },
  ]);
  const app = await createHubApp(hubAppDeps({
    session: sessions,
    db,
    tokens: identity.tokens,
    registry: new AdapterRegistry(),
    auth: { tokens: identity.tokens, enforceTailnetIdentity: false },
    approvals: createApprovalService(db, 60_000),
    webauthn,
  }));
  return { app, tokens: identity.tokens, webauthnStore: identity.webauthn, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

describe("WebAuthn-Routen mit weiterem Zugangsweg (ADR-0150)", () => {
  const netbird = { origin: "https://hub.example.org:7443", host: "hub.example.org:7443" };
  const fremd = { origin: "https://fremd.example.org", host: "fremd.example.org" };

  it("register/options folgt dem Origin der Anfrage: jede konfigurierte Adresse bekommt ihre rpId", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const headers = { authorization: `Bearer ${tokens.issue("phone-a").token}` };
      const options = (extra: Record<string, string>) =>
        app.inject({ method: "POST", url: "/api/webauthn/register/options", headers: { ...headers, ...extra } });
      const ueberNetbird = await options(netbird);
      const wieBisher = await options({ origin: "http://localhost" });
      expect(ueberNetbird.statusCode).toBe(200);
      expect(ueberNetbird.json()).toMatchObject({ rp: { id: "hub.example.org" } });
      expect(wieBisher.json()).toMatchObject({ rp: { id: "localhost" } });
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("eine Adresse ohne Zugangsweg bekommt 403 statt Optionen oder Entscheidung", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const headers = { authorization: `Bearer ${tokens.issue("phone-b").token}`, ...fremd };
      const options = await app.inject({ method: "POST", url: "/api/webauthn/register/options", headers });
      const decide = await app.inject({ method: "POST", url: "/api/approvals/does-not-matter/webauthn/decide", headers, payload: { decision: "approve", response: {} } });
      expect(options.statusCode).toBe(403);
      expect(decide.statusCode).toBe(403);
      expect(options.json()).toMatchObject({ error: expect.stringMatching(/origin/i) });
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("status und assert-options gelten je Adresse: der Passkey des einen Wegs gilt nicht für den anderen", async () => {
    const { app, tokens, webauthnStore, cleanup } = await buildApp();
    try {
      const headers = { authorization: `Bearer ${tokens.issue("phone-c").token}` };
      webauthnStore.saveCredential({ deviceLabel: "phone-c", rpId: "hub.example.org", credentialId: "cred-netbird", publicKey: "cHVibGlj", counter: 0 });
      const status = (extra: Record<string, string>) => app.inject({ method: "GET", url: "/api/webauthn/status", headers: { ...headers, ...extra } });
      const assertOptions = (extra: Record<string, string>) =>
        app.inject({ method: "POST", url: "/api/approvals/does-not-matter/webauthn/assert-options", headers: { ...headers, ...extra } });
      expect((await status(netbird)).json()).toEqual({ registered: true });
      expect((await status({ host: "localhost" })).json()).toEqual({ registered: false });

      const ueberNetbird = await assertOptions(netbird);
      expect(ueberNetbird.statusCode).toBe(200);
      expect(ueberNetbird.json()).toMatchObject({ allowCredentials: [{ id: "cred-netbird" }] });
      const wieBisher = await assertOptions({ origin: "http://localhost" });
      expect(wieBisher.statusCode).toBe(422);
      // BUG-0483: der Grund ist maschinenlesbar — die Oberfläche übersetzt ihn und nennt den nächsten Schritt.
      expect(wieBisher.json()).toMatchObject({ ok: false, code: "passkey_missing", detail: "no passkey registered for this device" });
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });
});
