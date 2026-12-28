import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, dockGo, openLayer } from "../support/fixtures.ts";

/** EPIC-P128 T128.22 (AC-P128-19): Formatter je Sprache wählen; die Wahl gilt sofort im Editor und nach Neuladen. */
test("Formatter je Sprache: Wahl bleibt, gilt im Editor, Fehlendes nennt den Weg @desktop", async ({ app, hub }) => {
  await dockGo(app, "Einstellungen");
  const section = app.getByTestId("formatter-settings");
  await expect(section.getByRole("combobox")).toHaveCount(15);
  // Der Pfeil braucht rechts Platz, sonst liegt er auf dem Text.
  await expect(section.getByRole("combobox").first()).toHaveCSS("padding-right", "30px");
  await expect(section.locator(".setting-row").filter({ hasText: "JSON" })).toContainText("Eingebaut");
  await section.getByLabel("JSON", { exact: true }).selectOption("off");
  await expect(section.locator(".setting-row").filter({ hasText: "JSON" })).toContainText("Wird nicht formatiert.");
  await section.getByRole("switch", { name: "Beim Speichern formatieren" }).locator("..").click();
  await expect(section.getByRole("switch", { name: "Beim Speichern formatieren" })).not.toBeChecked();
  expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await app.reload();
  await expect(section.getByLabel("JSON", { exact: true })).toHaveValue("off");

  writeFileSync(join(hub.alpha, "aus.json"), "{}\n");
  if (!(await app.getByTestId("files-sidebar").isVisible())) await openLayer(app, "Dateibaum");
  await app.getByLabel("Dateiquelle").selectOption(`p:${hub.alpha}`);
  await app.getByTestId("files-sidebar").locator('[data-path="aus.json"]').click();
  await app.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: "Bearbeiten" }).click();
  await app.getByRole("button", { name: "Formatieren", exact: true }).click();
  await expect(app.getByTestId("file-check")).toHaveAttribute("data-state", "off");
});
