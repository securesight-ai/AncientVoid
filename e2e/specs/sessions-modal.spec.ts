import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import { projectGit } from "../support/project-git.ts";

/** EPIC-P128 T128.3: das Sessions-Modal — Karten im Raster, Ziel ist das zuletzt gewählte Fenster (AC-P128-2, AC-P128-7). */
const modal = (page: Page) => page.getByRole("dialog", { name: "Sessions", exact: true });
const card = (page: Page, title: string) => modal(page).locator(".session-card").filter({ hasText: title });
const tile = (page: Page, n: number) => page.locator(`.tile[data-tile="${n}"]`);
const titles = (page: Page) => modal(page).locator(".session-title").allTextContents();
const field = (page: Page) => modal(page).getByRole("searchbox", { name: "Sessions filtern" });

async function openModal(page: Page): Promise<void> {
  await page.getByRole("navigation", { name: "Sidebar", exact: true }).getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(modal(page)).toBeVisible();
}

async function make(hub: TestHub, ...prompts: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const prompt of prompts) ids.push(await hub.createSession({ adapter: "opencode", prompt }));
  return ids;
}

test.describe("Sessions-Modal (EPIC-P128)", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("P129: Gruppen unabhängig falten und nur für die Suche öffnen", async ({ app, hub }) => {
    await make(hub, "Aufgabe LANGSAM");
    await openModal(app);
    const fold = modal(app).locator(".section-fold[aria-label=Arbeitet]");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(card(app, "LANGSAM")).toHaveCount(0);
    await field(app).fill("LANGSAM");
    await expect(card(app, "LANGSAM")).toBeVisible();
    await field(app).clear();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(card(app, "LANGSAM")).toBeVisible();
  });

  test("wählt ins zuletzt gewählte Fenster, tauscht offene Sessions und springt ins Antwortfeld", async ({ app, hub }) => {
    await make(hub, "Aufgabe Alpha", "Aufgabe Beta");
    await app.locator(".split-list .session-card").filter({ hasText: "Aufgabe Alpha" }).locator(".session-open").click();
    await app.getByRole("button", { name: "Vier als Raster" }).click();
    await app.keyboard.press("Alt+3");
    await openModal(app);
    await expect(modal(app).getByTestId("sessions-modal-target")).toHaveText("Öffnet in Fenster 3");
    await expect(field(app)).toBeFocused();
    await card(app, "Aufgabe Beta").locator(".session-open").click();
    await expect(modal(app)).toHaveCount(0);
    await expect(tile(app, 3).locator(".session-top-title")).toHaveText("Aufgabe Beta");
    await expect(tile(app, 2).locator(".tile-empty")).toBeVisible();
    await expect(tile(app, 3).locator(".composer textarea")).toBeFocused();
    await app.keyboard.type("noch nicht gesendet");

    // Schon offen: das Ziel wechselt per Alt+1 im offenen Modal, danach tauschen Fenster 1 und 3.
    await openModal(app);
    await app.keyboard.press("Alt+2");
    await expect(modal(app).getByTestId("sessions-modal-target")).toHaveText("Öffnet in Fenster 2");
    await app.keyboard.press("Alt+1");
    await expect(modal(app)).toBeVisible();
    await card(app, "Aufgabe Beta").locator(".session-open").click();
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Beta");
    await expect(tile(app, 1).locator(".composer textarea")).toHaveValue("noch nicht gesendet");
    await expect(tile(app, 3).locator(".session-top-title")).toHaveText("Aufgabe Alpha");
    await expect(app.locator(".tile .session-top-title")).toHaveCount(2);
  });

  test("Tastatur: filtern, Pfeile, Enter, Strg+Enter, Escape in zwei Stufen", async ({ app, hub }) => {
    await make(hub, "Aufgabe Alpha", "Aufgabe Beta", "Aufgabe Gamma");
    await app.locator(".split-list .session-card").filter({ hasText: "Aufgabe Alpha" }).locator(".session-open").click();
    await openModal(app);
    await expect(modal(app).locator(".session-card")).toHaveCount(3);
    await app.keyboard.type("beta");
    await expect(modal(app).locator(".session-card")).toHaveCount(1);
    await app.keyboard.press("Escape");
    await expect(field(app)).toHaveValue("");
    await expect(modal(app)).toBeVisible();

    const order = await titles(app);
    await app.keyboard.press("ArrowDown");
    await expect(card(app, order[0]!).locator(".session-open")).toBeFocused();
    // Der Fokus auf einer Karte legt keinen Tooltip mit ihrem Text über das Filterfeld.
    await expect(app.getByRole("tooltip")).toHaveCount(0);
    await app.keyboard.press("ArrowRight");
    await expect(card(app, order[1]!).locator(".session-open")).toBeFocused();
    await app.keyboard.press("ArrowUp");
    await expect(field(app)).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(modal(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Sessions", exact: true }).first()).toBeFocused();

    await app.keyboard.press("Enter");
    await app.keyboard.type("gamma");
    await expect(modal(app).locator(".session-card")).toHaveCount(1);
    await app.keyboard.press("Enter");
    await expect(app.locator(".tile")).toHaveCount(1);
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Gamma");

    await openModal(app);
    await app.keyboard.type("beta");
    await expect(modal(app).locator(".session-card")).toHaveCount(1);
    await app.keyboard.press("ArrowDown");
    await app.keyboard.press("Control+Enter");
    await expect(app.locator(".tile")).toHaveCount(2);
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Beta");
  });

  test("Alt+Super kurz antippen öffnet die Übersicht, eine dritte Taste nicht", async ({ app, hub }) => {
    await make(hub, "Aufgabe Alpha");
    await app.keyboard.down("Alt");
    await app.keyboard.down("Meta");
    await app.keyboard.press("KeyF");
    await app.keyboard.up("Meta");
    await app.keyboard.up("Alt");
    await expect(modal(app)).toHaveCount(0);
    await app.keyboard.down("Alt");
    await app.keyboard.down("Meta");
    await app.keyboard.up("Meta");
    await app.keyboard.up("Alt");
    await expect(modal(app)).toBeVisible();
    await app.screenshot({ path: test.info().outputPath("modal-alt-super.png") });
  });

  test("Karte: Git-Kürzel in einer Zeile; beim Überfahren hebt sie sich mit Glühen ab (BUG-0510)", async ({ app, hub }) => {
    projectGit(hub.alpha, "remote", "add", "origin", "https://github.com/example/alpha.git");
    await make(hub, "Aufgabe Alpha");
    await openModal(app);
    const alpha = card(app, "Aufgabe Alpha");
    const chips = alpha.locator(".vcs-chip");
    await expect(chips.nth(1)).toBeVisible();
    const tops = await chips.evaluateAll((all) => all.map((chip) => chip.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);

    const look = () => alpha.evaluate((el) => ({ width: el.getBoundingClientRect().width, shadow: getComputedStyle(el).boxShadow }));
    await field(app).hover();
    const rest = await look();
    await alpha.hover();
    await expect.poll(async () => (await look()).width).toBeGreaterThan(rest.width + 4);
    expect((await look()).shadow).not.toBe(rest.shadow);
    // Länger als die Hover-Verzögerung des Tooltips (350 ms).
    await app.waitForTimeout(600);
    await expect(app.getByRole("tooltip")).toHaveCount(0);
    await app.screenshot({ path: test.info().outputPath("modal-hover.png") });
  });

  test("öffnet auch bei eingeklappter Liste; Kartenmenü schließt vor dem Modal; Archiv per Schalter", async ({ app, hub }) => {
    await make(hub, "Aufgabe Alpha", "Aufgabe Beta");
    await app.getByRole("button", { name: /Liste einklappen/ }).click();
    await openModal(app);
    await card(app, "Aufgabe Alpha").getByRole("button", { name: /^Aktionen für/ }).click();
    await expect(modal(app).getByRole("menu")).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(modal(app).getByRole("menu")).toHaveCount(0);
    await expect(modal(app)).toBeVisible();

    await card(app, "Aufgabe Alpha").getByRole("button", { name: /^Aktionen für/ }).click();
    await modal(app).getByRole("menuitem", { name: "Archivieren" }).click();
    await expect(card(app, "Aufgabe Alpha")).toHaveCount(0);
    await modal(app).getByRole("button", { name: /^Archiv einschließen/ }).click();
    await expect(card(app, "Aufgabe Alpha")).toBeVisible();
    await expect(card(app, "Aufgabe Beta")).toBeVisible();

    // Löschen fragt nach, die Rückfrage liegt über dem Modal und schließt zuerst.
    await card(app, "Aufgabe Beta").getByRole("button", { name: /^Aktionen für/ }).click();
    await modal(app).getByRole("menuitem", { name: "Löschen" }).click();
    await expect(app.getByRole("dialog", { name: "Löschen" })).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(app.getByRole("dialog", { name: "Löschen" })).toHaveCount(0);
    await expect(modal(app)).toBeVisible();
  });

  test("20 Sessions unter 30 Meldungen je Sekunde: Fokus und Reihenfolge stehen, der Filter antwortet unter 200 ms (AC-P128-2)", async ({ app, hub }) => {
    test.setTimeout(120_000);
    const ids = await make(hub, ...Array.from({ length: 20 }, (_, i) => `Aufgabe ${String(i + 1).padStart(2, "0")}`));
    await openModal(app);
    await expect(modal(app).locator(".session-card")).toHaveCount(20);
    const before = await titles(app);
    await app.keyboard.press("ArrowDown");
    await app.keyboard.press("ArrowDown");
    const focused = await app.evaluate(() => document.activeElement?.querySelector(".session-title")?.textContent);

    // Anheften und Lösen verschiebt Karten zwischen Gruppen — ohne Haltung wanderte jede davon.
    // Feste Taktung ohne auf die Antwort zu warten, sonst bestimmt der Rechner die Rate.
    const sends: Promise<{ status: number }>[] = [];
    for (let sent = 0; sent < 90; sent += 1) {
      sends.push(hub.api(`/api/sessions/${ids[sent % ids.length]}/meta`, { body: { pinned: Math.floor(sent / ids.length) % 2 === 0 } }));
      await new Promise((next) => setTimeout(next, 33));
    }
    expect((await Promise.all(sends)).every((res) => res.status === 200)).toBe(true);
    // Fünf Runden: am Ende sind die ersten zehn angeheftet — die Meldungen sind also angekommen.
    await expect(modal(app).locator(".session-card").filter({ has: app.getByRole("button", { name: "Lösen", exact: true, includeHidden: true }) })).toHaveCount(10);
    expect(await app.evaluate(() => document.activeElement?.querySelector(".session-title")?.textContent)).toBe(focused);
    expect(await titles(app)).toEqual(before);

    const took = await app.evaluate(async () => {
      const input = document.querySelector<HTMLInputElement>(".sessions-modal input[type=search]")!;
      const grid = document.querySelector(".sessions-modal-grid")!;
      const start = performance.now();
      const done = new Promise<number>((resolve) => {
        new MutationObserver((_, watch) => {
          if (grid.querySelectorAll(".session-card").length !== 1) return;
          watch.disconnect();
          resolve(performance.now() - start);
        }).observe(grid, { childList: true });
      });
      input.value = "aufgabe 07";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      return done;
    });
    expect(took).toBeLessThan(200);
  });
});

test("Touch: das Modal öffnet ohne Bildschirmtastatur, Ziele sind mindestens 44 px groß", async ({ browser, hub }) => {
  await make(hub, "Aufgabe Alpha", "Aufgabe Beta");
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.addInitScript((token) => {
    localStorage.setItem("ancientvoid.token", token);
    localStorage.setItem("ancientvoid.language", "de");
    localStorage.setItem("ancientvoid.depth3d", "0");
  }, hub.token);
  await page.goto(hub.origin);
  await openModal(page);
  await expect(field(page)).not.toBeFocused();
  await expect(modal(page).locator(".session-open").first()).toBeFocused();
  const close = await modal(page).getByRole("button", { name: "Schließen" }).boundingBox();
  expect(Math.min(close!.width, close!.height)).toBeGreaterThanOrEqual(44);
  await card(page, "Aufgabe Beta").locator(".session-open").tap();
  await expect(modal(page)).toHaveCount(0);
  await expect(tile(page, 1).locator(".session-top-title")).toHaveText("Aufgabe Beta");
  await expect(tile(page, 1).locator(".composer textarea")).not.toBeFocused();
  await context.close();
});
