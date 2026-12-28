import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/** Hintergrundebene (EPIC-P128 T128.15): Farbverlauf in `#app::before`, Runenwürfel in `#app::after`. */
const layers = (page: Page) =>
  page.evaluate(() => {
    const root = document.getElementById("app")!;
    const shown = (pseudo: string) => {
      const style = getComputedStyle(root, pseudo);
      return style.content !== "none" && style.display !== "none";
    };
    return { gradient: shown("::before"), cube: shown("::after") };
  });

test("AC-P128-13: jeder Schalter entfernt nur seine Ebene, auch nach Neuladen @mobile @desktop", async ({ app, hub }) => {
  await app.goto(`${hub.origin}/#/einstellungen`);
  const cube = app.getByRole("switch", { name: "Würfel im Hintergrund" });
  const gradient = app.getByRole("switch", { name: "Farbverlauf im Hintergrund" });
  await expect(cube).toBeVisible();
  expect(await layers(app)).toEqual({ gradient: true, cube: true });

  await cube.click();
  await expect.poll(() => layers(app)).toEqual({ gradient: true, cube: false });
  await app.reload();
  await expect(cube).toBeVisible();
  expect(await layers(app)).toEqual({ gradient: true, cube: false });

  await cube.click();
  await gradient.click();
  await expect.poll(() => layers(app)).toEqual({ gradient: false, cube: true });
  await app.reload();
  await expect(cube).toBeVisible();
  expect(await layers(app)).toEqual({ gradient: false, cube: true });
});

test("Die Ebene nimmt keinen Klick entgegen @mobile @desktop", async ({ app }) => {
  const events = await app.evaluate(() => ["::before", "::after"].map((p) => getComputedStyle(document.getElementById("app")!, p).pointerEvents));
  expect(events).toEqual(["none", "none"]);
});
