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
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const dock = app.locator(".dock-stack:has(.chat-level)").first();
  await expect(dock).toBeVisible();
  await expect(dock.getByTestId("chat-level-details")).toHaveText("Werkzeuge");
  await expect(dock.getByTestId("chat-level-all")).toHaveText("Ereignisse");
  if (test.info().project.name === "desktop") {
    await expect.poll(() => dock.evaluate(el => el.clientHeight)).toBeLessThan(32);
    await dock.hover();
  } else {
    await expect.poll(() => dock.evaluate(el => el.clientHeight)).toBeGreaterThan(32);
  }
  const field = dock.locator(".composer-input");
  await expect(field).toBeVisible();
  await expect(dock.locator(".session-configure")).toBeHidden();
  await field.click();
  if (test.info().project.name === "desktop" && process.env.CHAT_SHOT) await app.screenshot({ path: process.env.CHAT_SHOT + "/Chat.png" });
  const model = dock.locator(".session-configure select").first();
  await expect(model).toBeVisible();
  await model.focus();
  await expect(model).toBeFocused();
  await app.mouse.move(10, 10);
  await expect(field).toBeInViewport();
});

test.describe("Traumzyklus", () => {
  test.use({ hubOptions: { netzTraum: true } });
  test("Paketprüfung ist ab Werk an und bleibt nach Neuladen aus @desktop", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    const toggle = app.getByRole("checkbox", { name: "Nächtliche Paketprüfung" });
    await expect(toggle).toBeChecked();
    const saved = app.waitForResponse(r => r.url().endsWith("/api/netz/traum/pakete") && r.request().method() === "PUT");
    await toggle.uncheck();
    expect((await saved).ok()).toBe(true);
    await app.reload();
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();
  });
});
