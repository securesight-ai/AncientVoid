import { dockGo, expect, test } from "../support/fixtures.ts";

test("Startdialog ohne Scrollen @desktop", async ({ app }) => {
  await app.setViewportSize({ width: 1366, height: 768 });
  await dockGo(app, "Neue Session");
  const modal = app.getByTestId("new-session-modal");
  await expect(modal.locator(".start-action button")).toBeVisible();
  await modal.getByRole("combobox", { name: "Adapter", exact: true }).selectOption("claude");
  await expect(modal.getByLabel("Modus")).toBeVisible();
  if (test.info().project.name === "desktop" && process.env.CHAT_SHOT) await app.screenshot({ path: process.env.CHAT_SHOT + "/Startdialog.png" });
  expect(await modal.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
});

test("Chatsteuerung am unteren Rand @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "Hallo" });
  // Erst nach dem Zug öffnen und das Öffnen mit dem Klick wiederholen, solange die Fläche den Zeiger
  // noch abfängt. Früher klappte das Dock dabei ein, wenn ein Ereignis die Seite neu ordnete (BUG-0527,
  // behoben); der Fall direkt darunter hält das fest.
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const dock = app.locator(".dock-stack:has(.chat-level)").first();
  await expect(dock).toBeVisible();
  await expect(dock.getByTestId("chat-level-details")).toHaveText("Werkzeuge");
  await expect(dock.getByTestId("chat-level-all")).toHaveText("Ereignisse");
  const field = dock.locator(".composer-input");
  if (test.info().project.name === "desktop") {
    await expect.poll(() => dock.evaluate(el => el.clientHeight)).toBeLessThan(32);
    await expect(async () => {
      await dock.hover();
      await expect(field).toBeVisible({ timeout: 1000 });
      await expect(dock.locator(".session-configure")).toBeHidden({ timeout: 1000 });
      await field.click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
  } else {
    await expect.poll(() => dock.evaluate(el => el.clientHeight)).toBeGreaterThan(32);
    await expect(field).toBeVisible();
    await expect(dock.locator(".session-configure")).toBeHidden();
    await field.click();
  }
  if (test.info().project.name === "desktop" && process.env.CHAT_SHOT) await app.screenshot({ path: process.env.CHAT_SHOT + "/Chat.png" });
  const model = dock.locator(".session-configure select").first();
  await expect(model).toBeVisible();
  await model.focus();
  await expect(model).toBeFocused();
  await app.mouse.move(10, 10);
  await expect(field).toBeInViewport();
});

test("Das geöffnete Dock bleibt offen, wenn unter dem ruhenden Zeiger ein Zug endet @desktop", async ({ app, hub }, info) => {
  test.skip(info.project.name !== "desktop", "Das Einziehen gibt es erst ab 1280 px.");
  // BUG-0527: Der Statuswechsel ordnet die Seite neu, das sticky Dock rückt weg, der Hover fällt weg.
  const id = await hub.createSession({ adapter: "opencode", prompt: "Hallo WARTE6" });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const dock = app.locator(".dock-stack:has(.chat-level)").first();
  await expect(dock).toBeVisible();
  await expect.poll(() => dock.evaluate((el) => el.clientHeight)).toBeLessThan(32);
  await dock.hover();
  await expect.poll(() => dock.evaluate((el) => el.clientHeight)).toBeGreaterThan(32);
  await expect(dock.locator(".composer-input")).toBeVisible();
  // Die ersten Schritte des Zugs (Attrappe: innerhalb einer Viertelsekunde) sind vorbei, die Antwort kommt nach 6 s.
  await app.waitForTimeout(1500);

  // Maus nicht bewegen und das Zugende abwarten: Die Seite ordnet sich neu.
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await expect(dock).toHaveAttribute("data-rest-open", "");
  await expect.poll(() => dock.evaluate((el) => el.clientHeight)).toBeGreaterThan(32);

  // Ohne erneutes Anfahren klickbar.
  await dock.locator(".composer-input").click();
  await expect(dock.locator(".session-configure")).toBeVisible();

  // Erst eine echte Zeigerbewegung aus dem Dock schließt es wieder.
  await app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await app.mouse.move(5, 5);
  await expect(dock).not.toHaveAttribute("data-rest-open");
  await expect.poll(() => dock.evaluate((el) => el.clientHeight)).toBeLessThan(32);
});

test.describe("Traumzyklus", () => {
  test.use({ hubOptions: { netzTraum: true } });
  test("Paketprüfung ist ab Werk aus und behält die gewählte Uhrzeit @desktop", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    const toggle = app.getByRole("checkbox", { name: "Nächtliche Paketprüfung" });
    await expect(toggle).not.toBeChecked();
    await app.getByLabel("Startstunde").selectOption("6");
    await expect(toggle).toBeEnabled();
    const saved = app.waitForResponse(r => r.url().endsWith("/api/netz/traum/pakete") && r.request().method() === "PUT" && r.request().postDataJSON().enabled === true);
    await app.route("**/api/netz/traum/pakete?modelle=1", route => route.fulfill({ json: ["demo"] }));
    await app.getByRole("button", { name: "Modelle laden", exact: true }).first().click();
    await app.getByRole("combobox", { name: "Modell-ID für Zusammenfassung" }).selectOption("demo");
    await toggle.check();
    expect((await saved).ok()).toBe(true);
    await app.reload();
    await expect(toggle).toBeChecked();
    await expect(app.getByLabel("Modell-ID für Zusammenfassung")).toHaveValue("demo");
    await expect(app.getByLabel("Startstunde")).toHaveValue("6");
    if (process.env.CHAT_SHOT) await toggle.locator("xpath=ancestor::section[1]").screenshot({ path: process.env.CHAT_SHOT + "/Paketcheck.png" });
  });
});

test("Paketbefunde einzeln in der Glocke entscheiden @desktop", async ({ app }) => {
  const seit = new Date().toISOString();
  const issues = ["eins", "zwei"].map(id => ({ id, seit, paket: id + "@1", hinweis: "deprecated" }));
  const antworten: boolean[] = [];
  await app.route("**/api/notifications?*", route => route.fulfill({ json: { lastId: 99, items: [
    { id: 99, kind: "netz.pakete", level: "warning", sessionId: "", createdAt: seit, title: "Testbefunde", detail: null },
  ] } }));
  await app.route("**/api/netz/traum/pakete", route => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      antworten.push(body.ja);
      Object.assign(issues.find(i => i.id === body.id)!, { entscheidung: body.ja ? 43 : "nein" });
    }
    return route.fulfill({ json: { issues } });
  });
  await app.reload();
  await app.getByRole("button", { name: /^Benachrichtigungen/ }).first().click();
  const row = app.locator(".notif-item").filter({ hasText: "Testbefunde" });
  await expect(row).toContainText("securesight-ai/AncientVoid");
  if (process.env.CHAT_SHOT) await app.locator(".notif-panel").screenshot({ path: process.env.CHAT_SHOT + "/Befunde.png" });
  await row.getByRole("button", { name: "Nein", exact: true }).first().click();
  await expect(row).toContainText("Abgelehnt");
  await row.getByRole("button", { name: "Ja", exact: true }).click();
  await expect(row.getByRole("link")).toHaveAttribute("href", "https://github.com/securesight-ai/AncientVoid/issues/43");
  expect(antworten).toEqual([false, true]);
});
