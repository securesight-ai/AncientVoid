import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";

const bild = async (app: Page, name: string): Promise<void> => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` });
};

/** Kai, 30.12.2026: die Denkstufe steht im /chat am Eingabefeld, mit den Stufen, die das laufende Modell annimmt (ADR-0158). */
test.describe("Chat: Denkstufe", () => {
  test.use({ hubOptions: { offline: true, acpEfforts: true, chat: { enabled: true, adapter: "acp", model: "lokal/klein" } } });

  test("gilt ab der ersten Frage, wechselt im Gespräch, geht zurück auf Standard @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    const stufe = app.getByTestId("chat-effort");
    await expect(stufe.locator("option")).toHaveText(["Standard (Hoch)", "Aus", "Wenig", "Hoch"]);
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await bild(app, "stufe-start");

    const antworten = app.locator(".chat-answer");
    await stufe.selectOption("low");
    await app.locator(".chat-input").fill("Erste Frage");
    await app.locator(".chat-send").click();
    await expect(antworten.last()).toContainText("Stufe low");
    await expect(stufe).toHaveValue("low");
    await expect(app.locator(".chat-status")).toHaveCount(0);

    await stufe.selectOption("none");
    const id = (await hub.sessions())[0]!.id;
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.configured" && e.payload.effort === "none"), "Stufe gewechselt");
    await app.locator(".chat-input").fill("Zweite Frage");
    await app.locator(".chat-send").click();
    await expect(antworten.last()).toContainText("Stufe none");
    // Ein Gespräch ohne Vorschläge zeigt keine Ersatz-Knöpfe („Erklär es genauer“).
    await expect(app.locator(".chat-followup")).toHaveCount(0);
    await bild(app, "stufe-gespraech");

    await app.reload();
    await expect(stufe).toHaveValue("none");
    await stufe.selectOption("");
    await app.locator(".chat-input").fill("Dritte Frage");
    await expect.poll(async () => (await hub.sessions())[0]!.effort ?? null).toBeNull();
    await app.locator(".chat-send").click();
    await expect(antworten.last()).toContainText("Stufe high");
  });
});

test.describe("Chat: Modell ohne Stufen", () => {
  test.use({ hubOptions: { offline: true, acpEfforts: true, chat: { enabled: true, adapter: "acp", model: "cloud/gross" } } });

  test("zeigt keine Auswahl", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await expect(app.locator(".chat-input")).toBeVisible();
    await app.waitForResponse((res) => res.url().includes("/api/adapters/acp/models"));
    await expect(app.getByTestId("chat-effort")).toHaveCount(0);
  });
});
