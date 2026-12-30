import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";

const bild = async (app: Page, name: string): Promise<void> => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` });
};

/** Kai, 30.12.2026: keine beliebigen „Erklär es genauer“-Knöpfe mehr; es steht nur da, was zur Antwort passt (ADR-0179, Nachtrag). */
test.describe("Chat: Weiterfragen", () => {
  test.use({ hubOptions: { offline: true, chat: { enabled: true, adapter: "claude" } } });

  test("zeigt die Vorschläge des Modells als Liste, erst nach dem Zug, und sonst nichts @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("REVIEWANGEBOT Änderung fertig");
    await app.locator(".chat-send").click();
    const fragen = app.locator(".chat-followup");
    await expect(fragen).toHaveCount(2);
    await expect(app.getByTestId("review-countdown")).toHaveText(/läuft in [45]:\d\d von selbst/);
    await expect(app.locator(".chat-status")).toHaveCount(0);
    // Eine Liste: gleiche Breite, linksbündig, nichts ragt hinaus.
    const boxen = await fragen.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) }; }));
    expect(new Set(boxen.map((b) => `${b.x}/${b.w}`)).size).toBe(1);
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await bild(app, "weiterfragen");

    // Die nächste Antwort nennt keine: weder ein fester Ersatz noch die Fragen von vorhin.
    await fragen.filter({ hasText: "PR öffnen" }).click();
    await expect(app.locator(".chat-answer")).toHaveCount(2);
    await expect(app.locator(".chat-status")).toHaveCount(0);
    await expect(fragen).toHaveCount(0);
  });

  test("eine Ansage im laufenden Zug hat keine Knöpfe @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("ZWISCHENANSAGE");
    await app.locator(".chat-send").click();
    const ansage = app.getByTestId("chat-interim");
    await expect(ansage).toContainText("Ich lese den Preis jetzt ab.");
    await expect(ansage.getByRole("button")).toHaveCount(0);
    await expect(app.locator(".chat-status")).toContainText("Ich lese nach …");
    await bild(app, "zwischenansage");
    await expect(app.locator(".chat-answer")).toContainText("Der Preis liegt bei 412 Euro");
  });
});
