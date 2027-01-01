import { test, expect, dockGo } from "../support/fixtures.ts";

test.describe("Anmeldung per Geräte-Token (BUG-0006, AC-P4.5-4)", () => {
  test("ohne Token erscheint die Token-Eingabe @desktop", async ({ page, hub }) => {
    await page.goto(hub.origin);
    await expect(page.getByRole("heading", { name: "AncientVoid" })).toBeVisible();
    await expect(page.getByLabel("Device-Token")).toBeVisible();
  });

  test("Kopplung zeigt die Adresse und respektiert reduzierte Bewegung @desktop", async ({ page, hub }) => {
    await page.goto(hub.origin);
    await expect(page.getByText(new URL(hub.origin).host, { exact: true })).toBeVisible();
    await page.getByText("Wo finde ich meinen Token?").click();
    await expect(page.getByPlaceholder("Token einfügen")).toBeVisible();
    await expect(page.locator(".pairing-help")).toContainText("Gerätenamen");
    await expect(page.locator(".profile-picker small")).toContainText("„Mehr“");
    await page.screenshot({path: test.info().outputPath("login.png"), fullPage: true});
    await expect(page.getByText("hubctl token issue mein-telefon")).toBeVisible();
    const cube = page.locator(".pairing-cube");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(cube.locator("img")).toHaveAttribute("src", /logo\.webp$/);
    await expect(cube.locator(".pairing-runes")).toHaveCount(2);
    await expect(cube).toHaveCSS("animation-name", "pairing-float");
    const glyph = cube.locator(".pairing-stream path").first();
    await expect(glyph).toHaveCSS("animation-name", "pairing-shift");
    await expect(cube.locator(".pairing-fire")).toHaveCSS("animation-name", "pairing-flare");
    await expect(cube.locator(".pairing-pulse").first()).toHaveCSS("animation-name", "pairing-energy");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(glyph).toHaveCSS("animation-name", "none");
    await expect(cube).toHaveCSS("animation-name", "none");
    await page.setViewportSize({ width: 360, height: 680 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await expect(page.getByLabel("Device-Token")).toHaveAttribute("type", "password");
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
