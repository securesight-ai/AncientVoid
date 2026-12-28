import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";

/** EPIC-P128 T128.2 (AC-P128-1): Vorgabe der Seitenleiste, Übernahme alter Stände, Rücksetzen. */
const rail = (page: Page) => page.getByRole("navigation", { name: "Sidebar", exact: true });
const entries = (page: Page) => rail(page).locator("[data-sidebar-id]").evaluateAll((all) => all.map((el) => el.getAttribute("data-sidebar-id")));
const DEFAULT = ["dashboard", "sessions", "new", "search", "projects", "terminal", "vault", "mockups", "system", "automationen", "settings"];

test.describe("Seitenleiste (EPIC-P128)", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("frisches Profil: Vorgabe; Verborgenes führt über die Suche; Rücksetzen stellt sie wieder her", async ({ app }) => {
    await expect(rail(app)).toBeVisible();
    expect(await entries(app)).toEqual(DEFAULT);

    await rail(app).getByRole("button", { name: "Suchen", exact: true }).click();
    const search = app.locator(".command-card");
    await search.getByRole("combobox", { name: "Auftrag", exact: true }).fill("Statistik");
    await search.getByRole("option", { name: "Werkzeug Statistik öffnen", exact: true }).click();
    await expect(app).toHaveURL(/#\/statistik/);

    await rail(app).getByRole("button", { name: "Einstellungen", exact: true }).click();
    const options = app.getByTestId("sidebar-settings");
    // Die System-Seiten stehen nicht mehr einzeln zur Wahl, sie liegen unter „System“.
    await expect(options.getByRole("switch", { name: "Statistik anzeigen", exact: true })).toHaveCount(0);
    await options.getByRole("switch", { name: "Swarms anzeigen", exact: true }).click();
    await options.getByRole("button", { name: "Terminal nach oben", exact: true }).click();
    const own = ["dashboard", "sessions", "new", "search", "terminal", "projects", "vault", "mockups", "system", "automationen", "swarms", "settings"];
    await expect.poll(() => entries(app)).toEqual(own);
    await app.reload();
    await expect.poll(() => entries(app)).toEqual(own);
    await options.getByRole("button", { name: "Sidebar zurücksetzen" }).click();
    await expect.poll(() => entries(app)).toEqual(DEFAULT);
  });
});

test("„System“ bündelt Provider-Status, Netz, Statistik und mehr; das Terminal bleibt eigener Eintrag @desktop", async ({ app }) => {
  await app.setViewportSize({ width: 1440, height: 900 });
  await app.reload();
  const system = rail(app).getByRole("button", { name: "System", exact: true });
  await system.click();
  await expect(app.locator(".status-page")).toBeVisible();
  await expect(system).toHaveAttribute("aria-current", "page");
  const tabs = app.getByRole("navigation", { name: "System", exact: true });
  await expect(tabs.getByRole("link")).toHaveText(["Provider-Status", "Netz", "Statistik", "Pentest", "Release-Notes", "Am PC eintippen"]);
  await tabs.getByRole("link", { name: "Netz", exact: true }).click();
  await expect(app.getByTestId("netz-page")).toBeVisible();
  await expect(system).toHaveAttribute("aria-current", "page");
  await expect(rail(app).getByRole("button", { name: "Terminal", exact: true })).toBeVisible();
  // Der Eintrag öffnet wieder die zuletzt besuchte System-Seite.
  await rail(app).getByRole("button", { name: "Start", exact: true }).click();
  await system.click();
  await expect(app.getByTestId("netz-page")).toBeVisible();
});

test("am Handy steht im Blatt „Mehr“ weiter alles", async ({ app }) => {
  await app.setViewportSize({ width: 390, height: 800 });
  await app.reload();
  await app.locator(".dock").getByRole("button", { name: "Mehr", exact: true }).click();
  const sheet = app.getByRole("dialog", { name: "Mehr" });
  for (const name of ["Swarms", "Fabric", "Medien", "Statistik", "Pentest", "Release-Notes"]) await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
});
