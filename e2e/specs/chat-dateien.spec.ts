import { expect, test } from "../support/fixtures.ts";

/**
 * P0057: Bilder und Dateien bleiben im Chat. Der Stand-in legt auf „SCAN“ ein Bild und „Beleg neu.pdf“ an und nennt beides in
 * der Antwort; der Name mit Leerzeichen ist Absicht.
 */
test.describe("Chat: Bilder und Dateien", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });

  test("ein Bild vergrößert sich im Chat, die Zurück-Geste schließt es; Dateien lädt ein Tipp herunter @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("Bitte SCAN");
    await app.locator(".chat-send").click();
    const image = app.getByTestId("chat-image");
    await expect(image).toBeVisible();
    const card = app.getByTestId("chat-file");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Beleg neu.pdf");
    await expect(card).toContainText("PDF");
    const chat = app.url();
    expect(chat).toMatch(/#\/chat\/.+/);
    const shot = async (name: string) => { if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` }); };
    await card.scrollIntoViewIfNeeded();
    await shot("dateien");

    // Antippen vergrößert, ein zweiter Tipp geht näher heran.
    await image.click();
    const big = app.getByTestId("chat-zoom-image");
    await expect(big).toBeVisible();
    await shot("gross");
    const before = (await big.boundingBox())!.width;
    // Unten getippt heißt: unten gelesen.
    const box = (await big.boundingBox())!;
    await app.mouse.click(box.x + box.width / 2, box.y + box.height * 0.9);
    await expect.poll(async () => (await big.boundingBox())!.width).toBeGreaterThan(before * 1.3);
    expect(await app.locator(".chat-zoom").evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
    await shot("naeher");
    const [fromView] = await Promise.all([app.waitForEvent("download"), app.locator(".attachment-lightbox-dl").click()]);
    expect(fromView.suggestedFilename()).toBe("seite-1.png");

    // Zurück und ✕ schließen nur das Bild.
    await app.goBack();
    await expect(big).toBeHidden();
    expect(app.url()).toBe(chat);
    await image.click();
    await expect(big).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(big).toBeHidden();
    expect(app.url()).toBe(chat);

    // Der kleine Knopf im Bild, die Karte und der Link im Text speichern unter dem richtigen Namen.
    const [fromImage] = await Promise.all([app.waitForEvent("download"), app.locator(".chat-image-save").click()]);
    expect(fromImage.suggestedFilename()).toBe("seite-1.png");
    const [fromCard] = await Promise.all([app.waitForEvent("download"), card.click()]);
    expect(fromCard.suggestedFilename()).toBe("Beleg neu.pdf");
    const [fromLink] = await Promise.all([app.waitForEvent("download"), app.locator(".chat-answer a.file-link").click()]);
    expect(fromLink.suggestedFilename()).toBe("Beleg neu.pdf");
    expect(app.url()).toBe(chat);
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
