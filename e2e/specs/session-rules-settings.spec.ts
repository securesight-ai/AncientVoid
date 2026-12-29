import { SESSION_RULES, SESSION_RULES_VERSION } from "@ancientvoid/contracts";
import { test, expect, dockGo } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import type { Locator, Page } from "@playwright/test";

/** EPIC-P114 T114.5 / ADR-0153: Einstellungsabschnitt „Sitzungsregeln“ — Wortlaut, Schalter des Betreibers, Fortschrittsdatei je Projekt. */
const URL_PATH = "/api/settings/session-rules";
type Entry = { enabled: boolean; path: string };
type View = { enabled: boolean; version: number; rules: string[]; projects: Record<string, Entry>; invalid: string[] };

async function openSettings(app: Page) {
  await dockGo(app, "Einstellungen");
  const section = app.getByTestId("session-rules-settings");
  await expect(section.getByTestId("session-rules-text").locator("li")).toHaveCount(SESSION_RULES.length);
  return section;
}

async function alphaPath(hub: TestHub): Promise<string> {
  const projects = (await hub.api<{ projects: Array<{ path: string; name: string }> }>("/api/projects")).body;
  const alpha = projects.projects.find((p) => p.name === "alpha");
  expect(alpha).toBeDefined();
  return alpha!.path;
}

async function addProject(section: Locator, path: string): Promise<void> {
  await section.getByLabel("Projekt hinzufügen").selectOption(path);
  await section.getByRole("button", { name: "Übernehmen" }).click();
  await expect(section.getByRole("switch", { name: `Fortschrittsdatei führen (${path})` })).toBeVisible();
}

const stored = async (hub: TestHub): Promise<Record<string, Entry>> =>
  (await hub.api<{ projects: Record<string, Entry> }>(URL_PATH)).body.projects;

test.describe("Einstellungen: Sitzungsregeln (EPIC-P114 T114.5)", () => {
  test("Wortlaut und Schalter des Betreibers sind lesbar; die Oberfläche spricht von Regeln, nicht von Garantie", async ({ app }) => {
    const section = await openSettings(app);
    await expect(section.getByTestId("session-rules-text")).toContainText("nenne den Beleg");
    // Der Harness-Hub liefert die Standardeinstellung: sessionRules.enabled ist aus.
    await expect(section.getByTestId("session-rules-state")).toHaveText("aus");
    await expect(section).toContainText(`Fassung ${SESSION_RULES_VERSION}`);
    await expect(section.locator(".settings-intro").first()).toContainText("sie erzwingen nichts");
    // ADR-0180: To-do-Liste und Learning-Loop hängen nicht an diesem Schalter.
    await expect(section.locator(".settings-intro").first()).toContainText("jede Session die To-do-Liste und die Learning-Loop");
    await expect(section).toContainText("Bei mehreren parallelen Worktrees");
  });

  test("Fortschrittsdatei je Projekt: hinzufügen, benennen, speichern — gegen die API gelesen, Neuladen zeigt denselben Stand", async ({ app, hub }) => {
    const alpha = await alphaPath(hub);
    expect(await stored(hub)).toEqual({});
    const section = await openSettings(app);

    await addProject(section, alpha);
    const file = section.getByLabel(`Dateiname (${alpha})`);
    await expect(section.getByRole("switch", { name: `Fortschrittsdatei führen (${alpha})` })).toBeChecked();
    await expect(file).toHaveValue("PROGRESS.md");
    // Erst Speichern schreibt: bis dahin kennt der Hub das Projekt nicht.
    expect(await stored(hub)).toEqual({});

    await file.fill("docs/stand.md");
    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(section.getByTestId("session-rules-saved")).toBeVisible();
    expect(await stored(hub)).toEqual({ [alpha]: { enabled: true, path: "docs/stand.md" } });

    await app.reload();
    const reloaded = await openSettings(app);
    await expect(reloaded.getByRole("switch", { name: `Fortschrittsdatei führen (${alpha})` })).toBeChecked();
    await expect(reloaded.getByLabel(`Dateiname (${alpha})`)).toHaveValue("docs/stand.md");
  });

  test("Ein ungültiger Dateiname bleibt im Gerät, der Hub behält seinen Stand; nach Korrektur speichert es", async ({ app, hub }) => {
    const alpha = await alphaPath(hub);
    const section = await openSettings(app);
    await addProject(section, alpha);

    await section.getByLabel(`Dateiname (${alpha})`).fill("../a.md");
    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(section.getByRole("alert")).toContainText("kein gültiger Dateiname");
    expect(await stored(hub)).toEqual({});

    await section.getByLabel(`Dateiname (${alpha})`).fill("notizen/stand_1.md");
    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(section.getByTestId("session-rules-saved")).toBeVisible();
    expect(await stored(hub)).toEqual({ [alpha]: { enabled: true, path: "notizen/stand_1.md" } });
  });

  test("Ausschalten statt löschen: der Eintrag bleibt mit seinem Dateinamen gespeichert", async ({ app, hub }) => {
    const alpha = await alphaPath(hub);
    await hub.api(URL_PATH, { method: "PUT", body: { projects: { [alpha]: { enabled: true, path: "docs/plan.md" } } } });

    const section = await openSettings(app);
    const lead = section.getByRole("switch", { name: `Fortschrittsdatei führen (${alpha})` });
    await expect(lead).toBeChecked();
    await expect(section.getByRole("button", { name: "Entfernen" })).toHaveCount(0);

    await lead.click();
    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(section.getByTestId("session-rules-saved")).toBeVisible();
    expect(await stored(hub)).toEqual({ [alpha]: { enabled: false, path: "docs/plan.md" } });

    await app.reload();
    await expect((await openSettings(app)).getByRole("switch", { name: `Fortschrittsdatei führen (${alpha})` })).not.toBeChecked();
  });

  test("Nicht lesbare gespeicherte Einträge werden genannt und verschwinden nach dem Speichern", async ({ app }) => {
    const view: View = { enabled: false, version: 1, rules: [...SESSION_RULES], projects: {}, invalid: ["/alt/projekt"] };
    await app.route(
      (url) => url.pathname === URL_PATH,
      (route) => (route.request().method() === "GET" ? route.fulfill({ json: view }) : route.fallback()),
      { times: 1 },
    );
    const section = await openSettings(app);
    await expect(section.getByTestId("session-rules-invalid")).toContainText("/alt/projekt");

    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(section.getByTestId("session-rules-invalid")).toHaveCount(0);
  });

  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("Abschnitt steht in der rechten Spalte, der Wortlaut bleibt ohne Seitwärts-Scrollen lesbar @desktop", async ({ app }) => {
      const section = await openSettings(app);
      const cols = await app.locator(".settings-col").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
      expect(cols).toHaveLength(2);
      expect((await section.boundingBox())!.x).toBeGreaterThanOrEqual(cols[1]!);
      for (const rule of await section.getByTestId("session-rules-text").locator("li").all()) await expect(rule).toBeVisible();
      expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  });
});
