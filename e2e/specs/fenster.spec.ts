import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/**
 * Fenster am Handy (Entwurf 2026-12-03_fenster, Variante A ohne Griff): ⧉ legt eine Ansicht ab,
 * Wischen auf der unteren Leiste wechselt, Hochwischen öffnet den Wechsler mit Karten.
 */

/** Ein Wisch als echte Touch-Folge auf dem Element (bubbelt bis `document`). */
async function swipe(page: Page, selector: string, dx: number, dy: number): Promise<void> {
  await page.locator(selector).first().evaluate(
    (el, [dx, dy]) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const touch = (cx: number, cy: number) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch(x, y)], changedTouches: [touch(x, y)] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [touch(x + dx, y + dy)] }));
    },
    [dx, dy] as const,
  );
}

test.describe("Fenster am Handy", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("ablegen, per Wisch wechseln, Wechsler zeigt alle, Karte schließt", async ({ app: page, hub }) => {
    const sessionId = await hub.createSession({ adapter: "dummy", prompt: "Fenster-Probe" });
    await page.goto(`${hub.origin}/#/sessions/${sessionId}`);
    // Im Session-Kopf steht das Ablegen im ⋮-Menü (die Zeile gehört Titel, Zustand, Pause und Stop).
    await page.locator(".session-menu summary").click();
    await page.getByRole("button", { name: /Als Fenster ablegen/ }).click();

    // Navigation über das Dock gehört dem Hauptfenster — das Fenster bleibt liegen.
    await page.goto(`${hub.origin}/#/swarms`);
    await expect(page.getByRole("heading", { name: "Swarms", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Als Fenster ablegen" }).click();
    await expect(page.getByRole("button", { name: /Offene Fenster \(2\)/ })).toBeVisible();

    // Nach rechts wischen auf dem Dock: zurück zur Session.
    await swipe(page, "nav.dock", 200, 0);
    await expect(page).toHaveURL(new RegExp(`#/sessions/${sessionId}$`));

    // Hochwischen auf der unteren Leiste der Session öffnet den Wechsler.
    await swipe(page, ".dock-stack", 0, -200);
    const switcher = page.getByRole("dialog", { name: "Fenster" });
    await expect(switcher).toBeVisible();
    await expect(switcher.locator(".pw-card")).toHaveCount(3); // App + zwei Fenster
    await expect(switcher.locator(".pw-card.current")).toContainText("Fenster-Probe");

    // Die Karte „App“ führt ins Hauptfenster; das Fenster über × schließen.
    await switcher.getByRole("button", { name: /Fenster „Agenten-Swarms“ schließen/ }).click();
    await expect(switcher.locator(".pw-card")).toHaveCount(2);
    await switcher.locator(".pw-card.main .pw-card-body").click();
    await expect(switcher).toBeHidden();
    await expect(page).toHaveURL(/#\/$/);

    // Bleibt über ein Neuladen erhalten.
    await page.reload();
    await expect(page.getByRole("button", { name: /Offene Fenster \(1\)/ })).toBeVisible();
  });

  test("Browser wird eigenes Fenster; Schließen führt zur Session zurück (AC-P119-5)", async ({ app: page, hub }) => {
    const sessionId = await hub.createSession({ adapter: "dummy", prompt: "Browser-Fenster" });
    await page.goto(`${hub.origin}/#/sessions/${sessionId}/browser`);
    await expect(page.getByTestId("browser-panel")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#/sessions/${sessionId}/browser$`));

    // ⧉ am Browser-Kopf: das Session-Menü liegt unter dem Arbeitsplatz.
    await page.getByRole("button", { name: "Browser in eigenes Fenster" }).click();
    await page.getByRole("button", { name: "Browser schließen" }).click();
    await expect(page.getByTestId("browser-panel")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`#/sessions/${sessionId}$`));

    await swipe(page, ".dock-stack", 0, -200);
    const switcher = page.getByRole("dialog", { name: "Fenster" });
    await expect(switcher).toBeVisible();
    await expect(switcher.locator(".pw-card")).toHaveCount(2);
    // Die Session-Karte trägt den Auftragstitel „Browser-Fenster“; die Art steht auf der Fensterkarte.
    const browserCard = switcher.locator(".pw-card:not(.main)");
    await expect(browserCard.locator(".pw-card-kind")).toHaveText("Browser");
    await expect(browserCard).toContainText("Browser-Fenster");
  });
});
