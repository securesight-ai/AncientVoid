import { test, expect } from "../support/fixtures.ts";

test("Companion importieren, prüfen, aktivieren und zu Nyx zurückkehren @desktop", async ({ app, hub }) => {
  await app.goto(hub.origin + "/#/einstellungen");
  await app.getByText("Companions", {exact: true}).first().click();
  const panel = app.locator(".companion-editor");
  const download = app.waitForEvent("download");
  await panel.getByRole("button", {name: "Vorlage herunterladen"}).click();
  const path = await (await download).path();
  const upload = panel.locator('input[accept=".zip"]');
  await upload.setInputFiles(path);
  await expect(panel.locator(".nyx-sprite")).toHaveCount(7);
  await panel.getByLabel("Name", {exact: true}).fill("Luna");
  const timing = panel.getByRole("spinbutton").first();
  await timing.fill("49");
  await expect(panel.getByRole("button", { name: "ZIP exportieren" })).toBeDisabled();
  await timing.fill("100");
  await expect(panel.getByRole("button", { name: "ZIP exportieren" })).toBeEnabled();
  await panel.getByRole("button", {name: "Speichern und aktivieren"}).click();
  await app.reload();
  await app.getByText("Companions", {exact: true}).first().click();
  await expect(panel.locator("select")).toContainText("Luna");
  await expect(app.locator(".topbar .nyx-button")).toHaveAccessibleName(/^Luna:/, { timeout: 2500 });
  await upload.setInputFiles({ name: "broken.zip", mimeType: "application/zip", buffer: Buffer.from("xxx") });
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.locator("select")).not.toHaveValue("");
  await panel.getByRole("button", {name: "Zurück zu Nyx"}).click();
  await expect(panel.locator("select")).toHaveValue("");
});
