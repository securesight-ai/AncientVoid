import { expect, test } from "../support/fixtures.ts";

/**
 * Kai, 30.12.2026: Eine Nachricht mit Passwort hielt der Hub im /chat an, ohne dass jemand gefragt wurde — der Dialog hing nur in
 * der klassischen Ansicht, und der Text war weg. Dieselbe Regel wie dort (EPIC-P97, `zugaenge-hinweis.spec.ts`).
 */
test.describe("Chat: Nachricht mit Passwort", () => {
  test.use({ hubOptions: { offline: true, chat: { enabled: true, adapter: "opencode" } } });

  test("fragt nach, gibt den Text zurück und sendet nur auf ausdrücklichen Wunsch @desktop", async ({ app, hub }) => {
    const value = `Holunder-${Date.now()}`;
    const text = `Sudo pw ist ${value}`;
    await app.goto(`${hub.origin}/#/chat`);
    const feld = app.locator(".chat-input");
    const held = app.getByTestId("secret-hold");

    // Schon die erste Frage eines Gesprächs.
    await feld.fill(text);
    await app.locator(".chat-send").click();
    await expect(held).toContainText("SUDO_PASSWORD");
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-passwort.png` });
    await held.getByRole("button", { name: "Nicht senden" }).click();
    await expect(held).toHaveCount(0);
    await expect(feld).toHaveValue(text);
    await expect(app.locator(".chat-error")).toHaveCount(0);
    expect(await hub.sessions()).toHaveLength(0);

    // Und mitten im Gespräch.
    await feld.fill("Hallo");
    await app.locator(".chat-send").click();
    await hub.until(async () => (await hub.sessions()).some((s) => s.status === "idle"), "erste Antwort");
    const id = (await hub.sessions())[0]!.id;
    await feld.fill(text);
    await app.locator(".chat-send").click();
    await held.getByRole("button", { name: "Trotzdem senden" }).click();
    await hub.until(async () => JSON.stringify(await hub.events(id)).includes("Sudo pw"), "bewusst gesendet");
    await expect(feld).toHaveValue("");
  });
});
