import { test, expect } from "../support/fixtures.ts";
import type { BrowserContext, Page } from "@playwright/test";

/** EPIC-P128 T128.16 bis T128.19: mehrere Bildschirme, jeder die volle App mit eigenem Arbeitsplatz. */
test.describe("Weitere Bildschirme", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(({ page: _page }, info) => test.skip(info.project.name !== "desktop", "weitere Bildschirme gibt es nur am PC"));

  const card = (app: Page, text: string) => app.locator(".split-list .session-card").filter({ hasText: text });
  const open = (app: Page, text: string) => card(app, text).locator(".session-open").click();
  const tile = (app: Page, n: number) => app.locator(`.tile[data-tile="${n}"]`);
  const title = (app: Page, n: number) => tile(app, n).locator(".session-top-title");
  async function another(app: Page, context: BrowserContext): Promise<Page> {
    const opened = context.waitForEvent("page");
    await app.getByRole("navigation", { name: "Sidebar", exact: true }).getByRole("button", { name: "Weiterer Bildschirm" }).click();
    const page = await opened;
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByTestId("desk-tag")).toBeVisible();
    return page;
  }

  test("AC-P128-14: drei Bildschirme mit eigenem Layout, auch nach Neuladen und Neustart @desktop", async ({ app, hub, context }) => {
    for (const name of ["Rotor", "Kompass", "Laterne"]) await hub.createSession({ adapter: "dummy", prompt: name });
    await open(app, "Rotor");
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();

    const two = await another(app, context);
    expect(new URL(two.url()).search).toBe("?desk=2");
    await expect(two.getByTestId("desk-tag")).toHaveAccessibleName("Bildschirm 2");
    // Die Nummer kostet keine zweite Reihe im Kopf.
    const head = (page: Page) => page.locator(".split-list .topbar").evaluate((el) => el.getBoundingClientRect().height);
    expect(await head(two)).toBeCloseTo(await head(app), 0);
    // Layout übernommen, Fenster frei, das erste Fenster unverändert.
    await expect(two.locator(".tile")).toHaveCount(2);
    await expect(two.locator(".tile .tile-empty")).toHaveCount(2);
    await expect(title(app, 1)).toHaveText("Rotor");
    await open(two, "Kompass");
    await expect(title(two, 1)).toHaveText("Kompass");

    const three = await another(two, context);
    await expect(three.getByTestId("desk-tag")).toHaveAccessibleName("Bildschirm 3");
    await three.getByRole("button", { name: "Vier als Raster" }).click();
    await open(three, "Laterne");
    await three.getByRole("button", { name: "Liste einklappen" }).click();

    for (const page of [app, two, three]) await page.reload();
    await expect(app.locator(".tile")).toHaveCount(2);
    await expect(title(app, 1)).toHaveText("Rotor");
    await expect(title(two, 1)).toHaveText("Kompass");
    await expect(three.locator(".tile")).toHaveCount(4);
    await expect(title(three, 1)).toHaveText("Laterne");
    await expect(three.locator(".split")).toHaveClass(/list-collapsed/);
    await expect(app.locator(".split")).not.toHaveClass(/list-collapsed/);

    // Leiste, Suche und Modal arbeiten auf jedem.
    await two.keyboard.press("Control+k");
    await expect(two.locator(".command-card input")).toBeVisible();
    await two.keyboard.press("Escape");
    await three.getByRole("navigation", { name: "Sidebar", exact: true }).getByRole("button", { name: "Sessions" }).click();
    await expect(three.getByRole("dialog", { name: "Sessions" })).toBeVisible();

    // Neustart: beide zu, Bildschirm 1 bietet sie einzeln an.
    await two.close();
    await three.close();
    await app.reload();
    await expect(app.getByRole("button", { name: "Bildschirm 3 öffnen" })).toBeVisible({ timeout: 15_000 });
    const back = context.waitForEvent("page");
    await app.getByRole("button", { name: "Bildschirm 2 öffnen" }).click();
    const again = await back;
    await expect(title(again, 1)).toHaveText("Kompass");
    await expect(app.getByRole("button", { name: "Bildschirm 2 öffnen" })).toHaveCount(0);
    await app.getByRole("button", { name: "Bildschirm 3 verwerfen" }).click();
    await expect(app.getByRole("button", { name: "Bildschirm 3 öffnen" })).toHaveCount(0);
  });

  test("AC-P128-15: Wählen tauscht zwischen Bildschirmen, der Entwurf wandert mit @desktop", async ({ app, hub, context }) => {
    for (const name of ["Rotor", "Kompass"]) await hub.createSession({ adapter: "dummy", prompt: name });
    await open(app, "Rotor");
    const two = await another(app, context);
    await open(two, "Kompass");
    await two.getByPlaceholder("Antworten…").fill("noch nicht gesendet");
    await expect(card(app, "Kompass").getByTestId("card-desk-no")).toHaveText("⧉2");
    await expect(card(two, "Rotor").getByTestId("card-desk-no")).toHaveText("⧉1");

    await open(app, "Kompass");
    await expect(title(app, 1)).toHaveText("Kompass");
    await expect(app.getByPlaceholder("Antworten…")).toHaveValue("noch nicht gesendet");
    await expect(title(two, 1)).toHaveText("Rotor");
    await expect(card(app, "Kompass").getByTestId("card-desk-no")).toHaveCount(0);
    await expect(card(app, "Rotor").getByTestId("card-desk-no")).toHaveText("⧉2");
  });

  test("AC-P128-15: antwortet der andere Bildschirm nicht, öffnet die Session trotzdem @desktop", async ({ app, hub, context }) => {
    for (const name of ["Rotor", "Kompass"]) await hub.createSession({ adapter: "dummy", prompt: name });
    await open(app, "Rotor");
    const two = await another(app, context);
    await open(two, "Kompass");
    await expect(card(app, "Kompass").getByTestId("card-desk-no")).toBeVisible();
    // Kanal abgeschnitten: das andere Fenster hört nichts mehr, lebt laut Register aber noch.
    await app.evaluate(() => { BroadcastChannel.prototype.postMessage = () => undefined; });
    await open(app, "Kompass");
    await expect(title(app, 1)).toHaveText("Kompass");
    await expect(title(two, 1)).toHaveText("Kompass");
  });

  test("Verschieben über das Menü: auf einen neuen Bildschirm und zurück @desktop", async ({ app, hub, context }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
    await open(app, "Rotor");
    const opened = context.waitForEvent("page");
    await app.getByRole("button", { name: "Auf Bildschirm …" }).click();
    await app.getByRole("menuitem", { name: "Neuer Bildschirm" }).click();
    const two = await opened;
    await two.setViewportSize({ width: 1440, height: 900 });
    await expect(title(two, 1)).toHaveText("Rotor");
    await expect(tile(app, 1).locator(".tile-empty")).toBeVisible();

    await two.getByRole("button", { name: "Auf Bildschirm …" }).click();
    await two.getByRole("menuitem", { name: "Auf Bildschirm 1 verschieben" }).click();
    await expect(title(app, 1)).toHaveText("Rotor");
    await expect(tile(two, 1).locator(".tile-empty")).toBeVisible();
  });

  test("ein eigenes Fenster kehrt nur auf den Bildschirm zurück, der es gelöst hat @desktop", async ({ app, hub, context }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
    const two = await another(app, context);
    await open(two, "Rotor");
    const popped = context.waitForEvent("page");
    await two.getByRole("button", { name: "Kachel 1 in eigenem Fenster öffnen" }).click();
    const popup = await popped;
    await expect(popup.locator(".session-topbar")).toBeVisible();
    await popup.getByRole("button", { name: "In die App zurück" }).click().catch(() => undefined);
    await expect(title(two, 1)).toHaveText("Rotor");
    await expect(tile(app, 1).locator(".tile-empty")).toBeVisible();
  });

  test("AC-P128-16: eine neue Meldung tönt auf genau einem Bildschirm, auch nach dem Schließen des ersten @desktop", async ({ app, hub, context }) => {
    // Zählt Klänge statt sie zu hören: jeder gespielte Ton legt mindestens einen Oszillator an.
    await context.addInitScript(() => {
      const make = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        document.documentElement.dataset.sounds = String(performance.now());
        return make.call(this);
      };
    });
    await app.reload();
    const two = await another(app, context);
    const three = await another(two, context);
    const speakers = async (pages: Page[]) => (await Promise.all(pages.map((p) => p.evaluate(() => document.documentElement.dataset.sounds ?? "")))).filter(Boolean).length;
    for (const page of [app, two, three]) await page.locator(".tile").first().click();
    await hub.createSession({ adapter: "dummy", prompt: "Meldung eins" });
    await expect.poll(() => speakers([app, two, three]), { timeout: 20_000 }).toBe(1);
    await three.waitForTimeout(1_500);
    expect(await speakers([app, two, three])).toBe(1);

    const loud = (await app.evaluate(() => document.documentElement.dataset.sounds ?? "")) ? app : two;
    const rest = [app, two, three].filter((p) => p !== loud);
    await loud.close();
    await hub.createSession({ adapter: "dummy", prompt: "Meldung zwei" });
    await expect.poll(() => speakers(rest), { timeout: 20_000 }).toBe(1);
  });
});
