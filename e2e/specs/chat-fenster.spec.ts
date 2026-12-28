import { expect, test } from "../support/fixtures.ts";

/**
 * Seitenleiste → Chat als eigenes Fenster (etwa für einen zweiten Bildschirm). Der Knopf erscheint nur, wenn der
 * Hub einen Chat anbietet; das Fenster zeigt die Chat-Fläche, folgt der Sitzung im Hash und schließt sich über
 * „bisherige Oberfläche“.
 */
test.describe("Chat-Fenster aus der Seitenleiste — ohne Hub-Profil", () => {
  test("kein Chat-Knopf in der Seitenleiste @desktop", async ({ app }) => {
    await expect(app.locator("nav.sidebar")).toBeVisible();
    await expect(app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" })).toHaveCount(0);
  });
});

test.describe("Chat-Fenster aus der Seitenleiste — mit Hub-Profil", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });

  test("öffnet den Chat als eigenes Fenster, ein zweiter Klick holt dasselbe Fenster nach vorn @desktop", async ({ app, context }) => {
    const knopf = app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" });
    await expect(knopf).toBeVisible();

    const popupP = context.waitForEvent("page");
    await knopf.click();
    const popup = await popupP;
    await popup.waitForLoadState();
    expect(popup.url()).toContain("window=1");
    expect(popup.url()).toContain("view=chat");
    expect(popup.url()).not.toMatch(/token/i);
    await expect(popup.getByRole("heading", { name: "Wie kann ich Ihnen weiterhelfen?", exact: true })).toBeVisible();
    // Das Hauptfenster bleibt in der klassischen Oberfläche.
    await expect(app).not.toHaveURL(/#\/chat/);

    // Die Fläche füllt das Fenster unter der Fensterleiste, ohne dass die ganze Seite scrollt.
    const passt = await popup.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1);
    expect(passt).toBe(true);

    // Frage im Fenster: die Sitzung landet im Hash des Fensters und übersteht ein Neuladen.
    await popup.locator(".chat-input").fill("FENSTERTEST Hallo");
    await popup.locator(".chat-send").click();
    await expect(popup).toHaveURL(/view=chat#\/chat\/[0-9a-f-]+$/);
    await expect(popup.locator(".chat-answer-text")).toContainText("Antwort auf");
    await popup.reload();
    await expect(popup.locator(".chat-question-text")).toHaveText("FENSTERTEST Hallo");

    // Zweiter Klick: kein zweites Fenster.
    const vorher = context.pages().length;
    await knopf.click();
    await app.waitForTimeout(500);
    expect(context.pages().length).toBe(vorher);

    // „Bisherige Oberfläche“ im Fenster schließt das Fenster.
    const zu = popup.waitForEvent("close");
    await popup.getByRole("button", { name: /bisherige Oberfläche öffnen/ }).click();
    await zu;
  });
});
