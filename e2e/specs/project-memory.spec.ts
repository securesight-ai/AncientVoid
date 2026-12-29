import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { projectMemoryPath, type ProjectMemoryView } from "@ancientvoid/contracts";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/** EPIC-P132 T132.4/T132.5: Zeile auf der Projektkarte und die Seite, die sie öffnet (AC-P132-6, AC-P132-7). */
async function seed(hub: TestHub): Promise<void> {
  await hub.createSession({ adapter: "dummy", prompt: "hallo" });
  await hub.until(async () => (await hub.sessions()).every((session) => session.status === "idle"), "session idle");
  const write = (rel: string, text: string): void => {
    mkdirSync(join(hub.alpha, rel, ".."), { recursive: true });
    writeFileSync(join(hub.alpha, rel), text);
  };
  write("sim/P0001-antworten-brechen-ab.md", "---\nid: P0001\ntitle: Antworten brechen ab\nstatus: open\n---\n\n- V1 2026-12-29\n  - **Result:** 11 statt 22 Fehler\n  - **Evidence:** log.txt\n");
  write("docs/adr/0001-lange-antworten.md", "# 0001: Lange Antworten erlauben\n\n- **Status:** accepted\n");
}

const alphaCard = (app: Page) => app.locator(".project-card").filter({ hasText: "alpha" });

test.describe("Projektgedächtnis (EPIC-P132)", () => {
  test("Neues erscheint als eine Zeile; antippen öffnet die Seite, danach ist die Zeile weg — auch nach Neuladen", async ({ app, hub }) => {
    await seed(hub);
    const view = (await hub.api<ProjectMemoryView>(`${projectMemoryPath}?project=${encodeURIComponent(hub.alpha)}`)).body;
    expect(view.counts).toEqual({ decisions: 1, checked: 1 });
    expect(view.status.inRepo).toBe(false);

    await app.getByRole("tab", { name: "Projekte" }).click();
    const line = alphaCard(app).getByTestId("project-memory-line");
    await expect(line).toBeVisible();
    await expect(line).toContainText("1 Entscheidung");
    await expect(line).not.toContainText("1 Entscheidungen");
    await expect(line).toContainText("1 geprüft");
    await expect(line).not.toContainText("offen");

    await line.click();
    const page = app.getByTestId("project-memory-page");
    await expect(page).toBeVisible();
    await expect(page).toContainText("Was wurde geprüft");
    await expect(page).toContainText("P0001");
    await expect(page).toContainText("0001 Lange Antworten erlauben");
    await app.screenshot({ path: "data/tmp-debug/projektgedaechtnis-seite.png" });
    await app.keyboard.press("Escape");
    await expect(app.getByTestId("project-memory-page")).toHaveCount(0);
    await expect(alphaCard(app).getByTestId("project-memory-line")).toHaveCount(0);

    await app.reload();
    await app.getByRole("tab", { name: "Projekte" }).click();
    await expect(alphaCard(app)).toBeVisible();
    await expect(app.getByTestId("project-memory-line")).toHaveCount(0);
  });

  test("ausgeschaltet: keine Zeile, kein Rest", async ({ app, hub }) => {
    await seed(hub);
    await app.evaluate(() => localStorage.setItem("ancientvoid.project-memory.off.v1", "1"));
    await app.reload();
    await app.getByRole("tab", { name: "Projekte" }).click();
    await expect(alphaCard(app)).toBeVisible();
    await expect(app.getByTestId("project-memory-line")).toHaveCount(0);
  });

  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("die Zeile steht in der Karte, ohne Seitwärts-Scrollen @desktop", async ({ app, hub }) => {
      await seed(hub);
      await app.getByRole("tab", { name: "Projekte" }).click();
      const line = alphaCard(app).getByTestId("project-memory-line");
      await expect(line).toBeVisible();
      await app.screenshot({ path: "data/tmp-debug/projektgedaechtnis-desktop.png" });
      expect(await app.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });
});
