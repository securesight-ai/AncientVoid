import { test, expect, dockGo } from "../support/fixtures.ts";

test.describe("Anmeldung per Geräte-Token (BUG-0006, AC-P4.5-4)", () => {
  test("ohne Token erscheint die Token-Eingabe @desktop", async ({ page, hub }) => {
    await page.goto(hub.origin);
    await expect(page.getByRole("heading", { name: "AncientVoid" })).toBeVisible();
    await expect(page.getByLabel("Device-Token")).toBeVisible();
  });

  test("BUG-0054: ein gespeichertes falsches Token nennt den Grund, statt stumm zu bleiben", async ({ page, hub }) => {
    await page.addInitScript(() => localStorage.setItem("ancientvoid.token", "alt-und-falsch"));
    await page.goto(hub.origin);
    await expect(page.getByRole("heading", { name: "AncientVoid" })).toBeVisible();
    await expect(page.getByText(/401|unauthori[sz]ed|token/i).last()).toBeVisible();
    await expect(page.getByRole("heading", { name: "AncientVoid", exact: true })).toHaveCount(0);
  });

  test("ein falsches Token wird abgelehnt und die Eingabe bleibt", async ({ page, hub }) => {
    await page.goto(hub.origin);
    await page.getByLabel("Device-Token").fill("falsches-token");
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByText(/401|unauthori[sz]ed|token/i).last()).toBeVisible();
    await expect(page.getByRole("heading", { name: "AncientVoid" })).toBeVisible();
  });

  test("ein gültiges Token öffnet die Übersicht und überlebt einen Reload @desktop", async ({ page, hub }) => {
    await page.goto(hub.origin);
    await expect(page.getByLabel("Bedienprofil")).toHaveValue("chat");
    await page.getByLabel("Device-Token").fill(hub.token);
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("heading", { name: "AncientVoid", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Bedienprofil")).toHaveValue("chat");
    await expect(page.getByRole("heading", { name: "AncientVoid", exact: true })).toBeVisible();
  });

  test("das Auge zeigt das Token im Klartext", async ({ page, hub }) => {
    await page.goto(hub.origin);
    const field = page.getByLabel("Device-Token");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByTitle("Token anzeigen").click();
    await expect(field).toHaveAttribute("type", "text");
  });

  test("„Geräte-Token wechseln“ führt zurück zur Eingabe", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    await app.getByRole("button", { name: "Geräte-Token wechseln" }).click();
    await expect(app.getByRole("heading", { name: "AncientVoid" })).toBeVisible();
  });
});
