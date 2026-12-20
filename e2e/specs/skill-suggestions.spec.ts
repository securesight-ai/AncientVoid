import { skillSuggestionsPath, type SkillSuggestionsView } from "@ancientvoid/contracts";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/** EPIC-P114 T114.9: Vorschlagskarte je Projekt in der Übersicht — Ansehen, Anlegen, Nicht mehr vorschlagen (AC-P114-8). */
const RUN = "npm run lint\nnpm test";

/** Zwei Sessions in „alpha“ laufen dieselbe Folge: die erste zweimal, die zweite einmal. */
async function seed(hub: TestHub): Promise<void> {
  const ids = [await hub.createSession({ adapter: "dummy", prompt: `Ablauf\n${RUN}\n${RUN}` }), await hub.createSession({ adapter: "dummy", prompt: `Ablauf\n${RUN}` })];
  await hub.until(async () => (await hub.sessions()).every((session) => session.status === "idle"), "sessions idle");
  for (const id of ids) await hub.until(async () => (await hub.events(id)).filter((event) => event.type === "tool_use").length > 0, "shell calls persisted");
}

const suggestionsOf = async (hub: TestHub): Promise<SkillSuggestionsView["suggestions"]> =>
  (await hub.api<SkillSuggestionsView>(`${skillSuggestionsPath}?project=${encodeURIComponent(hub.alpha)}`)).body.suggestions;

async function openAlphaCard(app: Page): Promise<Locator> {
  await app.getByRole("tab", { name: "Projekte" }).click();
  const card = app.locator(".project-card").filter({ hasText: "alpha" }).getByTestId("skill-suggestion");
  await expect(card).toBeVisible();
  return card;
}

test.describe("Skill-Vorschläge (EPIC-P114 T114.9)", () => {
  test.use({ hubOptions: { commandsDummy: true } });

  test("die Karte zeigt Ablauf und Häufigkeit, Ansehen zeigt die Einzelheiten", async ({ app, hub }) => {
    await seed(hub);
    const card = await openAlphaCard(app);
    await expect(card).toContainText("mindestens 3-mal in 2 Sessions");
    await expect(card.locator(".skill-suggestion-steps li")).toHaveText(["npm run lint", "npm test"]);
    await expect(card.getByRole("button", { name: "Anlegen" })).toBeVisible();
    await card.getByRole("button", { name: "Ansehen" }).click();
    await expect(card).toContainText("scripts/npm-run.mjs");
    await expect(card).toContainText("Zuletzt");
  });

  test("AC-P114-8: Anlegen öffnet Neue Session mit vorbereitetem Auftrag und schreibt vorher keine Datei", async ({ app, hub }) => {
    await seed(hub);
    const skillsBefore = JSON.stringify((await hub.api("/api/skills?project=" + encodeURIComponent(hub.alpha))).body);
    const card = await openAlphaCard(app);
    await card.getByRole("button", { name: "Anlegen" }).click();

    await expect(app).toHaveURL(/#\/neu$/);
    const order = app.locator(".composer-input");
    await expect(order).toHaveValue(/Leg einen Skill/);
    await expect(order).toHaveValue(/1\. npm run lint\n2\. npm test/);
    expect(await app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.newSession.last") ?? "{}").project)).toBe(hub.alpha);
    expect(JSON.stringify((await hub.api("/api/skills?project=" + encodeURIComponent(hub.alpha))).body)).toBe(skillsBefore);
    expect(await suggestionsOf(hub)).toHaveLength(1);
  });

  test("AC-P114-8: Nicht mehr vorschlagen lässt die Karte verschwinden, auch nach Neuladen", async ({ app, hub }) => {
    await seed(hub);
    const card = await openAlphaCard(app);
    await card.getByRole("button", { name: "Nicht mehr vorschlagen" }).click();
    await expect(card).toHaveCount(0);
    expect(await suggestionsOf(hub)).toEqual([]);

    await app.reload();
    await app.getByRole("tab", { name: "Projekte" }).click();
    await expect(app.locator(".project-card").filter({ hasText: "alpha" })).toBeVisible();
    await expect(app.getByTestId("skill-suggestion")).toHaveCount(0);
  });

  test("höchstens eine neue Karte je Projekt und Tag: nach Neuladen kommt keine zweite", async ({ app, hub }) => {
    await seed(hub);
    await openAlphaCard(app);
    await app.reload();
    await app.getByRole("tab", { name: "Projekte" }).click();
    await expect(app.locator(".project-card").filter({ hasText: "alpha" })).toBeVisible();
    await expect(app.getByTestId("skill-suggestion")).toHaveCount(0);
  });

  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("die Karte steht im Projekt, ohne Seitwärts-Scrollen @desktop", async ({ app, hub }) => {
      await seed(hub);
      const card = await openAlphaCard(app);
      await card.getByRole("button", { name: "Ansehen" }).click();
      await expect(card.getByRole("button", { name: "Weniger" })).toBeVisible();
      expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  });
});
