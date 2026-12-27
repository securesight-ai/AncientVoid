import { expect, test } from "../support/fixtures.ts";

/**
 * Chat-Fassade WP2 — die Fläche hängt an einem einzigen Hub-Profil (`GET /api/chat/profile`).
 *
 * Im Fixture-Hub ist das Config-Feld `chat` nicht gesetzt, also ist der Chat abgeschaltet.
 * Belegt wird genau diese Grenze: `#/chat` zeigt den ehrlichen Hinweis statt einer leeren
 * Eingabe, der Kopf bleibt der Weg zurück, und die klassische Oberfläche bekommt ohne
 * eingeschalteten Chat keinen Umschalter. Die eigentliche Interaktion (Sitzung, Antwort,
 * Verlauf) folgt im Interaktionspaket und bekommt dann eigene Specs.
 */
test.describe("Chat-Fassade WP2 — Fläche ohne Hub-Profil", () => {
  test("AC-CHAT-1: #/chat ohne Chat-Profil zeigt den Hinweis; kein Chat-Umschalter in der klassischen Oberfläche", async ({ app }) => {
    await expect(app.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);

    await app.evaluate(() => {
      location.hash = "#/chat";
    });
    await expect(app.getByText("Dieser Hub bietet keinen Chat an.")).toBeVisible();
    await expect(app.getByRole("heading", { name: "Was möchten Sie wissen?", exact: true })).toHaveCount(0);

    await app.getByRole("button", { name: /bisherige Oberfläche öffnen/ }).click();
    await expect(app).toHaveURL(/#\/$/);
    await expect(app.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);
  });
});
