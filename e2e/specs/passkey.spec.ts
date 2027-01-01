import type { Page } from "@playwright/test";
import { test, expect, dockGo } from "../support/fixtures.ts";
import { phone } from "../support/phone.ts";
import { virtualAuthenticator } from "../support/passkey.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * Passkey im E2E-Gate: die echte Zeremonie im Browser (WebAuthn) gegen den echten Hub. Chromes virtueller
 * Authentifikator übernimmt Biometrie und PIN. Der Test-Hub steht dafür unter `http://localhost` — ein Passkey
 * gilt je rpId, und die muss zur Adresse passen, unter der die App offen ist.
 */
test.describe("Passkey", () => {
  test.skip(phone.active, "das echte Handy hat keinen virtuellen Authentifikator");

  test.use({ hubOptions: { webauthn: true } });

  const KARTE = ".session-approvals .approval-card";

  /** Die Einstellungen unter der Adresse des Passkeys offen; der Hub ist dann dort angemeldet. */
  async function einstellungen(app: Page, hub: TestHub): Promise<void> {
    await virtualAuthenticator(app);
    await app.goto(hub.localOrigin);
    await dockGo(app, "Einstellungen");
  }

  async function registrieren(app: Page, hub: TestHub): Promise<void> {
    await einstellungen(app, hub);
    await app.getByRole("button", { name: "Passkey registrieren" }).click();
    await expect(app.getByText("✓ registriert")).toBeVisible();
    expect((await hub.api("/api/webauthn/status")).body).toEqual({ registered: true });
  }

  for (const ort of ["Karte", "Einstellungen"]) {
    test(`Registrierung an der Stelle ${ort} abgebrochen, erneuter Versuch entscheidet keine Freigabe`, async ({ app, hub }) => {
      await virtualAuthenticator(app);
      const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG GEFAHR" });
      await app.goto(ort === "Einstellungen" ? hub.localOrigin : `${hub.localOrigin}/#/sessions/${id}`);
      if (ort === "Einstellungen") await dockGo(app, "Einstellungen");
      const bereich = ort === "Karte" ? app.locator(KARTE) : app.locator("body");
      const registrieren = bereich.getByRole("button", { name: "Passkey registrieren" });
      await app.evaluate(() => {
        const create = navigator.credentials.create.bind(navigator.credentials);
        navigator.credentials.create = async () => {
          navigator.credentials.create = create;
          throw new DOMException("The operation either timed out or was not allowed. https://www.w3.org/TR/webauthn-2/", "NotAllowedError");
        };
      });
      await registrieren.click();
      await expect(registrieren).toBeEnabled();
      expect((await hub.api("/api/webauthn/status")).body).toEqual({ registered: false });
      await expect(bereich).toContainText("Passkey für localhost wurde nicht eingerichtet", { timeout: 4000 });
      await expect(bereich).not.toContainText("www.w3.org/TR/webauthn");
      await registrieren.click();
      await expect(registrieren).toHaveCount(0);
      await expect.poll(async () => (await hub.api("/api/webauthn/status")).body).toEqual({ registered: true });
      expect((await hub.api("/api/approvals?status=pending")).body).toHaveLength(1);
    });
  }

  test("in den Einstellungen registriert: der Hub führt den Nachweis für dieses Gerät und diese Adresse", async ({ app, hub }) => {
    expect((await hub.api("/api/webauthn/status")).body).toEqual({ registered: false });
    await registrieren(app, hub);
    // Nach dem Neuladen kommt der Stand vom Hub, nicht aus der Seite.
    await app.reload();
    await expect(app.getByText("✓ registriert")).toBeVisible();
    await expect(app.getByRole("button", { name: "Passkey registrieren" })).toHaveCount(0);
  });

  test("an der Freigabekarte registriert und mit dem Passkey freigegeben: das Werkzeug läuft, die Freigabe trägt die Nachweis-Marke", async ({ app, hub }) => {
    await virtualAuthenticator(app);
    const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG GEFAHR" });
    await app.goto(`${hub.localOrigin}/#/sessions/${id}`);
    const karte = app.locator(KARTE);
    await expect(karte.getByRole("status")).toContainText("Kein Passkey auf diesem Gerät");
    await karte.getByRole("button", { name: "Passkey registrieren" }).click();
    await expect(karte.getByRole("status")).toHaveCount(0);
    await expect(karte.getByRole("button", { name: "Passkey registrieren" })).toHaveCount(0);

    await karte.locator(".approval-reason").fill("In der Testumgebung geprüft");
    await karte.getByRole("button", { name: /Mit Passkey freigeben/ }).click();
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "tool_result"), "das Werkzeug läuft nach der Freigabe");
    const [freigabe] = (await hub.api<{ status: string; signature: string | null; decidedByLabel: string | null }[]>("/api/approvals")).body;
    expect(freigabe).toMatchObject({ status: "approved", decidedByLabel: "e2e" });
    // die Marke des geprüften Nachweises: SHA-256 als Hex
    expect(freigabe?.signature).toMatch(/^[0-9a-f]{64}$/);
    await expect(karte).toHaveCount(0);
  });

  test("ist ein Passkey registriert, bleibt die Freigabe biometrisch: ohne Passkey gibt es sie nicht", async ({ app, hub }) => {
    await registrieren(app, hub);
    const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG GEFAHR" });
    const wartend = async () => (await hub.api<{ id: string; class: string }[]>("/api/approvals?status=pending")).body;
    await hub.until(async () => (await wartend()).length === 1, "die Freigabe wartet");
    const freigabe = (await wartend())[0]!;
    expect(freigabe.class).toBe("destructive");

    const ausdruecklich = await hub.api(`/api/approvals/${freigabe.id}/decide`, { body: { decision: "approve", reason: "trotzdem", withoutPasskey: true } });
    expect(ausdruecklich.status).toBe(422);
    expect(ausdruecklich.body).toMatchObject({ ok: false, code: "passkey_registered" });

    await app.goto(`${hub.localOrigin}/#/sessions/${id}`);
    const karte = app.locator(KARTE);
    await expect(karte.getByRole("button", { name: /Mit Passkey freigeben/ })).toBeVisible();
    await expect(karte.getByRole("button", { name: "Passkey registrieren" })).toHaveCount(0);
    await expect(karte.getByRole("status")).toHaveCount(0);
    expect((await hub.api<{ status: string }[]>(`/api/approvals?status=pending`)).body.map((a) => a.status)).toEqual(["pending"]);
  });
});
