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

