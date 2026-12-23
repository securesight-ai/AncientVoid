import { dockGo, expect, test } from "../support/fixtures.ts";

type StoredApps = { version: number; entries: { name: string; visible: boolean }[] };

/**
 * EPIC-P115 T115.2: Apps in den Einstellungen. Zwei Einträge anlegen, ordnen, ausblenden; nach Reload
 * sind sie in dieser Reihenfolge wieder da. Entfernen streicht nur die Verknüpfung: Kein Klick lädt eine
 * App, die PWA spricht den Speicher der App nie an.
 */
test.describe("Apps in den Einstellungen (EPIC-P115)", () => {
  test("AC-P115-2: zwei Einträge anlegen, ordnen, ausblenden; nach Reload wieder da; kein Klick lädt eine App", async ({ app }) => {
    let appRequests = 0;
    await app.route(/^https:\/\/(alpha|beta)\.example\//, (route) => {
      appRequests++;
      return route.abort();
    });
    const stored = (): Promise<StoredApps | null> => app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.apps.v1") ?? "null"));

    await dockGo(app, "Einstellungen");
    const section = app.getByTestId("apps-settings");
    const names = () => section.locator(".setting-title");
    await expect(section.getByText("Noch keine Apps.")).toBeVisible();

    const add = async (name: string, url: string): Promise<void> => {
      await section.getByRole("button", { name: "Hinzufügen" }).click();
      const form = app.getByTestId("apps-form");
      await form.getByRole("textbox", { name: /^Name/ }).fill(name);
      await form.getByRole("textbox", { name: /^Ziel/ }).fill(url);
      await expect(form.getByTestId("apps-opens-as")).toHaveText("Öffnungsart: Extern");
      await form.getByRole("button", { name: "Speichern" }).click();
      await expect(form).toHaveCount(0);
    };
    await add("Alpha", "https://alpha.example/");
    await add("Beta", "https://beta.example/");
    await expect(names()).toHaveText(["Alpha", "Beta"]);

    await section.getByRole("button", { name: "Beta nach oben" }).click();
    await expect(names()).toHaveText(["Beta", "Alpha"]);
    await section.getByRole("switch", { name: "Alpha anzeigen" }).click();
    await expect(section.getByRole("switch", { name: "Alpha anzeigen" })).not.toBeChecked();
    expect((await stored())?.entries.map((entry) => [entry.name, entry.visible])).toEqual([["Beta", true], ["Alpha", false]]);

    await app.reload();
    await dockGo(app, "Einstellungen");
    await expect(names()).toHaveText(["Beta", "Alpha"]);
    await expect(section.getByRole("switch", { name: "Alpha anzeigen" })).not.toBeChecked();

    await section.locator("[data-app-id]").filter({ hasText: "Beta" }).getByRole("button", { name: "Entfernen" }).click();
    await expect(names()).toHaveText(["Alpha"]);
    expect((await stored())?.entries.map((entry) => entry.name)).toEqual(["Alpha"]);
    expect(appRequests, "kein Klick hat eine App geladen").toBe(0);
  });

  test("AC-P115-3: ein beschädigter Eintrag wird gemeldet; die Einstellungen bleiben bedienbar, auch ohne Hub", async ({ app }) => {
    const DAMAGED = JSON.stringify({
      version: 1,
      entries: [{ id: "keine-kennung", name: "Kaputt", icon: "browser", visible: true, kind: "external", url: "https://alpha.example/" }],
    });
    await app.evaluate((raw) => localStorage.setItem("ancientvoid.apps.v1", raw), DAMAGED);

    await dockGo(app, "Einstellungen");
    const section = app.getByTestId("apps-settings");
    const defects = section.getByTestId("apps-defects");
    await expect(defects).toContainText("Eintrag 1 ist beschädigt (Kennung) und wird übersprungen.");
    await expect(section.getByText("Noch keine Apps.")).toBeVisible();
    await expect(app.locator(".settings-section > header h3").first()).toBeVisible();

    await app.context().setOffline(true);
    try {
      await section.getByRole("button", { name: "Beschädigte Einträge entfernen" }).click();
      await expect(defects).toHaveCount(0);
      await section.getByRole("button", { name: "Hinzufügen" }).click();
      const form = app.getByTestId("apps-form");
      await form.getByRole("textbox", { name: /^Name/ }).fill("Offline");
      await form.getByRole("textbox", { name: /^Ziel/ }).fill("https://offline.example/");
      await form.getByRole("button", { name: "Speichern" }).click();
      await expect(form).toHaveCount(0);
      await expect(section.locator(".setting-title")).toHaveText(["Offline"]);
    } finally {
      await app.context().setOffline(false);
    }
    const stored = await app.evaluate((): StoredApps | null => JSON.parse(localStorage.getItem("ancientvoid.apps.v1") ?? "null"));
    expect(stored?.entries.map((entry) => entry.name)).toEqual(["Offline"]);
  });
});
