import { expect, openHead, test } from "../support/fixtures.ts";

/**
 * Seitenleiste → Chat als eigenes Fenster (etwa für einen zweiten Bildschirm). Der Knopf erscheint nur, wenn der
 * Hub einen Chat anbietet; das Fenster zeigt die Chat-Fläche, folgt der Sitzung im Hash und schließt sich über
 * „bisherige Oberfläche“.
 */
/** Die Seitenleiste gibt es nur am PC. */
const nurPc = () => test.skip(({ isMobile }) => isMobile, "Seitenleiste nur am PC");

test.describe("Chat-Fenster aus der Seitenleiste — ohne Hub-Profil", () => {
  nurPc();
  test("kein Chat-Knopf in der Seitenleiste @desktop", async ({ app }) => {
    await expect(app.locator("nav.sidebar")).toBeVisible();
    await expect(app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" })).toHaveCount(0);
  });
});

test.describe("Chat-Fenster aus der Seitenleiste — mit Hub-Profil", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });
  nurPc();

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
    await (await openHead(popup)).getByTestId("chat-classic").click();
    await zu;
  });

  test("lässt sich das Fenster nicht schließen, wird es über „In die App zurück“ selbst zur App @desktop", async ({ app, context }) => {
    // Ein nach dem Browserneustart wiederhergestelltes Fenster gilt nicht mehr als vom Skript geöffnet: close() bleibt dort ohne Wirkung.
    await context.addInitScript(() => { window.close = () => undefined; });
    const popupP = context.waitForEvent("page");
    await app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" }).click();
    const popup = await popupP;
    await popup.getByRole("button", { name: "In die App zurück" }).click();
    await expect(popup.locator("nav.sidebar")).toBeVisible();
    await expect(popup).not.toHaveURL(/window=1|#\/chat/);
  });

  test("nach einem gescheiterten Profil-Abruf kommen die Einstiege zurück, ohne neu zu laden @desktop", async ({ app, hub, context }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Erzaehl kurz was" });
    const profil = "**/api/chat/profile";
    await context.route(profil, (route) => route.abort());
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    // Kopfzeile und Kachel fragen je einmal; beide müssen gescheitert sein, bevor der Weg frei ist.
    const abrufe = [1, 2].map(() => app.waitForEvent("requestfailed", { predicate: (r) => r.url().includes("/api/chat/profile") }));
    await app.reload();
    await Promise.all(abrufe);
    await expect(app.locator(".head").first()).toBeVisible();
    await expect(app.locator(".chat-entry-button")).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" })).toHaveCount(0);

    await context.unroute(profil);
    await app.evaluate(() => { window.dispatchEvent(new Event("focus")); });
    await expect((await openHead(app)).getByRole("button", { name: "Einfacher Chat" })).toBeVisible();
    await expect(app.getByRole("button", { name: "Chat in eigenem Fenster öffnen" })).toBeVisible();
  });
});

/** BUG-0525: Die Seitenleiste gibt es auch am Tablet und am aufgeklappten Foldable. Dort legt `window.open` eine Seite vor die App. */
test.describe("Chat aus der Seitenleiste am Touch-Gerät", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });
  test.skip(({ isMobile }) => !isMobile, "nur mit Touch");

  test("öffnet in der App und der Knopf oben rechts führt dorthin zurück, wo man war @tablet", async ({ app, context }) => {
    test.skip(test.info().project.name !== "tablet", "die Seitenleiste gibt es erst ab 700 px");
    await app.locator('nav.sidebar [data-sidebar-id="settings"]').click();
    const vorher = app.url();
    await app.getByRole("button", { name: "Zur Chat-Oberfläche" }).last().click();
    await expect(app.locator(".chat-input")).toBeVisible();
    expect(context.pages()).toHaveLength(1);

    await app.locator(".chat-input").fill("Hallo vom Tablet");
    await app.locator(".chat-send").click();
    await expect(app.locator(".chat-answer-text")).toContainText("Antwort auf");

    const zurueck = app.getByRole("button", { name: "In die App zurück" });
    const kasten = (await zurueck.boundingBox())!;
    expect(kasten.x + kasten.width).toBeGreaterThan(app.viewportSize()!.width - 80);
    await zurueck.tap();
    await expect(app.locator("nav.sidebar")).toBeVisible();
    expect(app.url()).toBe(vorher);
  });
});
