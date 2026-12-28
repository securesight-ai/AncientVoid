import type { Page } from "@playwright/test";
import { dockGo, expect, test } from "../support/fixtures.ts";

/** EPIC-P128 T128.24 (AC-P128-21): linker Rand blendet sich nur auf Wunsch aus und kommt beim Berühren zurück. */
const rail = (page: Page) => page.getByRole("navigation", { name: "Sidebar", exact: true });
/** Rechte Kante der Leiste: 56 sichtbar, 8 nur der Griff. */
const railEdge = async (page: Page) => { const box = (await page.locator(".split-list .dock-stack").boundingBox())!; return Math.round(box.x + box.width); };
const away = (page: Page) => page.mouse.move(900, 600);

test.describe("Linker Rand", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("ab Werk sichtbar; eingeschaltet kommen Leiste und eingeklappte Liste nur beim Berühren @desktop", async ({ app, hub }, info) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Alpha" });
    const card = app.locator(".split-list .session-card").filter({ hasText: "Aufgabe Alpha" });
    await expect(card).toBeVisible();
    await away(app);
    expect(await railEdge(app)).toBe(56);

    await dockGo(app, "Einstellungen");
    const option = app.getByTestId("sidebar-settings").getByRole("switch", { name: "Linken Rand automatisch ausblenden" });
    await expect(option).not.toBeChecked();
    await option.locator("..").click();
    await expect(option).toBeChecked();
    await app.reload();
    await away(app);
    await expect.poll(() => railEdge(app)).toBe(8);
    // Die offene Liste bleibt stehen, eingeklappt wird sie weiter mit dem Knopf.
    await expect(card).toBeVisible();
    await app.mouse.move(3, 450);
    await expect.poll(() => railEdge(app)).toBe(56);
    await app.screenshot({ path: info.outputPath("leiste.png") });
    await away(app);
    await expect.poll(() => railEdge(app)).toBe(8);

    await app.locator(".tile-list-toggle").click();
    await away(app);
    await expect(card).toBeHidden();
    const tile = await app.locator(".tile").first().boundingBox();
    expect(tile!.x).toBeLessThan(20);
    await app.mouse.move(3, 450);
    await expect(card).toBeVisible();
    await expect.poll(() => railEdge(app)).toBe(56);
    expect(await app.locator(".tile").first().boundingBox()).toEqual(tile);
    await app.waitForTimeout(400);
    await app.screenshot({ path: info.outputPath("liste.png") });
    await card.locator(".session-open").click();
    await expect(app.locator(".tile .session-top-title")).toHaveText("Aufgabe Alpha");
    await away(app);
    await expect(card).toBeHidden();
    await app.waitForTimeout(400);
    await app.screenshot({ path: info.outputPath("zu.png") });

    // Tastatur: Fokus in der Leiste holt sie herein.
    await rail(app).getByRole("button", { name: "Start", exact: true }).focus();
    await app.keyboard.press("ArrowDown");
    await expect.poll(() => railEdge(app)).toBe(56);
    await expect(card).toBeVisible();
  });
});
