import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/** EPIC-P128 T128.23 (AC-P128-20): Kopf der Übersicht und Kachelleiste sind ab Werk eingeklappt. */
async function start(app: Page, hub: TestHub): Promise<void> {
  for (const name of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) await hub.createSession({ adapter: "opencode", prompt: `Aufgabe ${name}` });
  await app.evaluate(() => {
    localStorage.setItem("ancientvoid.e2e.fold", "product");
    for (const key of ["ancientvoid.tileBarFolded", "ancientvoid.overview.headOpen"]) localStorage.removeItem(key);
  });
  await app.reload();
  await expect(app.locator(".dashboard .session-card")).toHaveCount(5);
}
const controls = (area: Locator) =>
  area.evaluate((el) => [...el.querySelectorAll("button, input")].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length);
const head = (app: Page) => app.locator(".dashboard .overview-head");
const fold = (app: Page) => app.getByTestId("overview-fold");
const projects = (app: Page) => head(app).getByRole("tab", { name: "Projekte" });

test("Handy: ein Schalter klappt den Kopf der Übersicht dauerhaft auf und zu", async ({ app, hub }, info) => {
  test.skip(info.project.name !== "mobile", "Touch");
  await start(app, hub);
  expect(await controls(head(app))).toBe(1);
  await expect(fold(app)).toHaveText("Sessions");
  const size = (await fold(app).boundingBox())!;
  expect(size.height).toBeGreaterThanOrEqual(44);
  const card = app.locator(".dashboard .session-card").first();
  const folded = (await card.boundingBox())!.y;
  await fold(app).tap();
  await expect(projects(app)).toBeVisible();
  expect(await controls(head(app))).toBe(7);
  expect((await card.boundingBox())!.y).toBeGreaterThan(folded);
  await app.reload();
  await expect(projects(app)).toBeVisible();
  await fold(app).tap();
  await expect(projects(app)).toBeHidden();
  await app.reload();
  await expect(app.locator(".dashboard .session-card")).toHaveCount(5);
  await expect(projects(app)).toBeHidden();
});

test.describe("PC", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("Überfahren klappt auf, ohne etwas zu verschieben; der Schalter hält fest @desktop", async ({ app, hub }) => {
    await start(app, hub);
    const bar = app.getByRole("toolbar", { name: "Kachel-Layout" });
    const two = bar.getByRole("button", { name: "Zwei nebeneinander" });
    await app.mouse.move(700, 600);
    expect(await controls(bar)).toBe(2);
    expect(await controls(head(app))).toBe(1);

    const tileAt = await app.locator(".tile").first().boundingBox();
    const cardAt = await app.locator(".dashboard .session-card").first().boundingBox();
    await app.getByTestId("toggle-layout").hover();
    await expect(two).toBeVisible();
    expect(await app.locator(".tile").first().boundingBox()).toEqual(tileAt);
    await two.click();
    await expect(app.locator(".tile")).toHaveCount(2);
    await app.mouse.move(700, 600);
    await expect(two).toBeHidden();

    await fold(app).hover();
    await expect(projects(app)).toBeVisible();
    expect((await app.locator(".dashboard .session-card").first().boundingBox())!.y).toBe(cardAt!.y); // Die Höhe folgt dem Karteninhalt.
    await projects(app).click();
    await expect(fold(app)).toHaveText("Projekte");
    await head(app).getByRole("tab", { name: "Sessions" }).click();
    // Der Filter bleibt offen, solange er etwas ausblendet; Zuklappen räumt ihn weg.
    await head(app).getByRole("searchbox").fill("Beta");
    await app.mouse.move(700, 600);
    await expect(app.locator(".dashboard .session-card")).toHaveCount(1);
    await expect(head(app).getByRole("searchbox")).toBeVisible();
    await fold(app).click();
    await expect(projects(app)).toBeHidden();
    await expect(app.locator(".dashboard .session-card")).toHaveCount(5);

    // Festhalten überlebt das Neuladen; nach dem Zuklappen bleibt die Leiste zu, obwohl die Maus noch darauf steht.
    await app.getByTestId("toggle-layout").click();
    await app.mouse.move(700, 600);
    await expect(two).toBeVisible();
    await app.reload();
    await expect(two).toBeVisible();
    await app.getByTestId("toggle-layout").click();
    await app.waitForTimeout(500);
    await expect(two).toBeHidden();
  });

  test("Tastatur: Fokus klappt auf, Tab führt hinein und hinaus @desktop", async ({ app, hub }) => {
    await start(app, hub);
    await app.mouse.move(700, 600);
    await app.locator(".tile-list-toggle").focus();
    await app.keyboard.press("Tab");
    await expect(app.getByTestId("toggle-layout")).toBeFocused();
    await app.keyboard.press("Tab");
    await expect(app.getByRole("button", { name: "Eine Kachel" })).toBeFocused();
    await fold(app).focus();
    await app.keyboard.press("Tab");
    await expect(projects(app).or(head(app).getByRole("tab", { name: "Sessions" })).and(app.locator(":focus"))).toBeVisible();
    await expect(app.locator(".tile-bar .fold-panel")).toBeHidden();
  });
});
