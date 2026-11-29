import { expect, test } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

// EPIC-P85 T85.2 (BUG-0290): die zentrale Link-Klick-Policy auf dem Klickweg.
// Im Browser-Tab (hier gemessen): eigener Hub-Ursprung mit Hash-Route bleibt
// in-app; fremder Ursprung behält den unveränderten Weg ins zweite Fenster.
// Die Installation auf echten Geräten (WebAPK, iOS) misst T85.1 — hier läuft
// serviceWorkers: block, also der Browser-Tab-Pfad.

async function chatMitLink(app: Page, hub: TestHub, url: string): Promise<void> {
  const id = await hub.createSession({ adapter: "opencode", prompt: url });
  await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort mit Link");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await app.getByRole("button", { name: "Chat" }).click();
  await expect(app.getByRole("link", { name: url })).toBeVisible();
}

test("Tap auf den eigenen Hub-Link bleibt in-app — kein zweites Fenster", async ({ app, hub }) => {
  const url = `${hub.origin}/#/geraete`;
  await chatMitLink(app, hub, url);
  const popup = app.waitForEvent("popup", { timeout: 2500 }).catch(() => null);
  await app.getByRole("link", { name: url }).tap();
  expect(await popup).toBeNull();
  await expect(app).toHaveURL(/#\/geraete$/);
});

test("@desktop: Klick auf den eigenen Hub-Link bleibt in-app — kein zweites Fenster", async ({ app, hub }) => {
  const url = `${hub.origin}/#/geraete`;
  await chatMitLink(app, hub, url);
  const popup = app.waitForEvent("popup", { timeout: 2500 }).catch(() => null);
  await app.getByRole("link", { name: url }).click();
  expect(await popup).toBeNull();
  await expect(app).toHaveURL(/#\/geraete$/);
});

test("Tap auf einen Link fremden Ursprungs öffnet das zweite Fenster (unveränderter Weg)", async ({ app, hub }) => {
  const url = `http://localhost:${new URL(hub.origin).port}/p85-fremder-ursprung`;
  await chatMitLink(app, hub, url);
  const popupP = app.waitForEvent("popup");
  await app.getByRole("link", { name: url }).tap();
  const popup = await popupP;
  await popup.waitForURL(url);
  await popup.close();
});

test("@desktop: Klick auf einen Link fremden Ursprungs öffnet das zweite Fenster (unveränderter Weg)", async ({ app, hub }) => {
  const url = `http://localhost:${new URL(hub.origin).port}/p85-fremder-ursprung`;
  await chatMitLink(app, hub, url);
  const popupP = app.waitForEvent("popup");
  await app.getByRole("link", { name: url }).click();
  const popup = await popupP;
  await popup.waitForURL(url);
  await popup.close();
});
