import type { Page } from "@playwright/test";
import { dockGo, expect, test } from "../support/fixtures.ts";

/** Der Starter am Rechner des Hubs, wie der Hub ihn meldet: eine Kennung mit Leerzeichen, drei Arten. */
const LAUNCHER = {
  available: true,
  apps: [
    { id: "Google Maps", name: "Google Maps", comment: null, icon: "google-maps", kind: "webapp" },
    { id: "kalch", name: "Rechner", comment: null, icon: "org.gnome.Calculator", kind: "app" },
    { id: "nvim", name: "Neovim", comment: null, icon: "nvim", kind: "terminal" },
    { id: "zen", name: "Excalidraw", comment: "Zeichnen", icon: "excalidraw", kind: "webapp" },
  ],
};
type StoredApps = { version: number; entries: { id: string; name: string; kind: string; desktopId?: string }[] };

/**
 * EPIC-P125 (AC-P125-5 bis AC-P125-8): Apps aus dem Starter übernehmen und von AncientVoid starten.
 * Der Starter am Rechner des Hubs ist hier nachgebildet: Liste, Start und Symbole antwortet die Spec —
 * kein Fenster geht auf. Lesen und Starten des echten Starters prüft `apps/hub/test/features/apps/`.
 */
/** Ein gültiges Bild 1 × 1: Die einzige App der Liste, zu der der nachgebildete Starter ein Symbol hat. */
const ICON = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const ICON_PATH = "/api/apps/desktop/Google%20Maps/icon";

async function stubLauncher(page: Page, state: unknown, answers: Record<string, { status: number; body: unknown }> = {}) {
  const starts: string[] = [];
  await page.route("**/api/apps/desktop", (route) => route.fulfill({ json: state }));
  await page.route(/\/api\/apps\/desktop\/[^/]+\/icon$/, (route) =>
    new URL(route.request().url()).pathname === ICON_PATH
      ? route.fulfill({ status: 200, contentType: "image/png", body: ICON })
      : route.fulfill({ status: 404, json: { error: "kein Symbol für diesen Eintrag" } }),
  );
  await page.route(/\/api\/apps\/desktop\/[^/]+\/start$/, (route) => {
    const path = new URL(route.request().url()).pathname;
    starts.push(`${route.request().method()} ${path}`);
    const answer = answers[path] ?? { status: 200, body: { ok: true, app: LAUNCHER.apps[0] } };
    return route.fulfill({ status: answer.status, json: answer.body });
  });
  return starts;
}

const stored = (page: Page): Promise<StoredApps> => page.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.apps.v1") ?? '{"version":0,"entries":[]}'));
const picker = (page: Page) => page.getByTestId("launcher-picker");
/** Bilder nur, wenn `APPS_SHOT` einen Ordner nennt — für die Sichtprüfung, nicht Teil der Prüfung; erst, wenn Einblendungen vorbei sind. */
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.APPS_SHOT) await page.screenshot({ path: `${process.env.APPS_SHOT}/${test.info().project.name}-${name}.png`, animations: "disabled" });
};

/** Die Seite sagt „wird geöffnet“ schon vor der Antwort des Hubs: Der Nachweis des Aufrufs wartet auf ihn. */
const recorded = (starts: string[]) => expect.poll(() => [...starts]);

/** Schreibt übernommene Einträge direkt in die Geräteliste, wie die Übernahme es täte. */
async function seedDesktopApps(page: Page, list: [name: string, desktopId: string][]): Promise<void> {
  const entries = list.map(([name, desktopId], n) => ({ id: `11111111-1111-4111-8111-${String(n + 1).padStart(12, "0")}`, name, icon: "browser", visible: true, kind: "desktop", desktopId }));
  await page.evaluate((all) => localStorage.setItem("ancientvoid.apps.v1", JSON.stringify({ version: 1, entries: all })), entries);
}

test.describe("Apps aus dem Starter (EPIC-P125)", () => {
  test("AC-P125-5: mehrere Einträge auf einmal übernehmen, mit Suche; eine Kennung nur einmal", async ({ app }) => {
    await stubLauncher(app, LAUNCHER);
    await dockGo(app, "Einstellungen");
    const section = app.getByTestId("apps-settings");
    const names = () => section.locator(".setting-title");

    await section.getByRole("button", { name: "Vom Starter übernehmen" }).click();
    await expect(picker(app).getByTestId("launcher-list").locator(".launcher-row")).toHaveCount(4);
    await expect(picker(app).getByRole("switch", { name: "Excalidraw · Web-App" })).not.toBeChecked();
    // AC-P125-7: Das Symbol aus dem Starter steht neben dem Namen; ohne Symbol bleibt das der Liste.
    await expect(picker(app).locator('.launcher-row[data-desktop-id="Google Maps"] img.launcher-icon')).toBeVisible();
    await expect(picker(app).locator('.launcher-row[data-desktop-id="zen"] img.launcher-icon')).toHaveCount(0);
    await shot(app, "1-starter");
    // Die Suche trifft den Namen; vor dem zweiten Eintrag steht wieder die ganze Liste.
    await picker(app).getByRole("searchbox", { name: "App suchen" }).fill("ze");
    await expect(picker(app).getByTestId("launcher-list").locator(".launcher-row")).toHaveCount(1);
    await picker(app).getByRole("switch", { name: "Excalidraw · Web-App" }).click();
    await picker(app).getByRole("searchbox", { name: "App suchen" }).fill("");
    await picker(app).getByRole("switch", { name: "Google Maps · Web-App" }).click();
    await picker(app).getByRole("button", { name: "Ausgewählte übernehmen" }).click();
    await expect(picker(app)).toHaveCount(0);
    await expect(names()).toHaveText(["Google Maps", "Excalidraw"]);
    await expect(section.locator(".setting-hint")).toHaveText(["Am Rechner des Hubs", "Am Rechner des Hubs"]);
    await expect(section.locator('[data-app-id] img.launcher-icon')).toHaveCount(1);
    const entries = (await stored(app)).entries;
    expect(entries.map((entry) => [entry.kind, entry.desktopId])).toEqual([["desktop", "Google Maps"], ["desktop", "zen"]]);
    await shot(app, "2-uebernommen");

    // Was übernommen ist, bleibt: Der Dialog zeigt es als übernommen, sein Schalter ist zu.
    await section.getByRole("button", { name: "Vom Starter übernehmen" }).click();
    await expect(picker(app).getByRole("switch", { name: "Excalidraw · Web-App" })).toBeDisabled();
    await expect(picker(app).getByTestId("launcher-list")).toContainText("übernommen");
    await picker(app).getByRole("button", { name: "Abbrechen" }).click();
  });

  test("AC-P125-6: der Tipp auf den Eintrag startet am Hub und AncientVoid meldet es; ein Scheitern nennt den Grund", async ({ app, hub }) => {
    const starts = await stubLauncher(app, LAUNCHER, {
      "/api/apps/desktop/zen/start": { status: 500, body: { ok: false, reason: "failed", detail: "kein Eintrag: zen" } },
      "/api/apps/desktop/nvim/start": { status: 404, body: { ok: false, reason: "not-found", detail: null } },
    });
    await seedDesktopApps(app, [["Excalidraw", "zen"], ["Neovim", "nvim"], ["Google Maps", "Google Maps"]]);
    await app.reload();
    const base = "11111111-1111-4111-8111-";

    // Der Menüeintrag unter „Apps“ führt auf diese Seite; sie startet, sobald sie aufgeht.
    await app.goto(`${hub.origin}/#/apps/${base}000000000003`);
    await expect(app.getByTestId("app-launch-status")).toContainText("„Google Maps“ wird am Rechner des Hubs geöffnet");
    await recorded(starts).toEqual(["POST /api/apps/desktop/Google%20Maps/start"]);
    await shot(app, "3-start");

    await app.goto(`${hub.origin}/#/apps/${base}000000000001`);
    const page = app.getByTestId("app-page");
    await expect(app.getByTestId("app-launch-status")).toContainText("„Excalidraw“ ist nicht aufgegangen: kein Eintrag: zen");
    await expect(page.getByRole("button", { name: "Erneut öffnen" })).toBeVisible();
    await expect.poll(() => starts.at(-1)).toBe("POST /api/apps/desktop/zen/start");
    await shot(app, "4-fehler");

    // Fehlt der Eintrag im Starter, geht er mit einem Tipp aus der Liste.
    await app.goto(`${hub.origin}/#/apps/${base}000000000002`);
    await expect(app.getByTestId("app-launch-status")).toContainText("„Neovim“ fehlt im Starter am Rechner des Hubs");
    await app.getByRole("button", { name: "Eintrag entfernen" }).click();
    expect((await stored(app)).entries.map((item) => item.name).sort()).toEqual(["Excalidraw", "Google Maps"]);
  });

  test("AC-P125-6: am Handy startet der Tipp im Blatt „Mehr“ unter „Apps“", async ({ app }) => {
    const starts = await stubLauncher(app, LAUNCHER);
    // Reload, nicht `goto("#/")`: Die Adresse ist schon dieselbe, und die Liste liest die App nur beim Start.
    await seedDesktopApps(app, [["Excalidraw", "zen"]]);
    await app.reload();
    await dockGo(app, "Excalidraw");
    await expect(app.getByTestId("app-launch-status")).toContainText("„Excalidraw“ wird am Rechner des Hubs geöffnet");
    await recorded(starts).toEqual(["POST /api/apps/desktop/zen/start"]);
    await shot(app, "5-handy-menue");
  });

  test("AC-P125-7: am Handy zeigt die Fensterkarte eines Starter-Eintrags dessen Symbol — ohne Symbol im Starter das der Liste", async ({ app, hub }) => {
    await stubLauncher(app, LAUNCHER);
    await seedDesktopApps(app, [["Excalidraw", "zen"], ["Google Maps", "Google Maps"]]);
    await app.reload();
    const pin = app.getByRole("button", { name: "Als Fenster ablegen" });
    // Google Maps hat im nachgebildeten Starter ein Symbol, Excalidraw nicht; beide Seiten werden Fenster.
    for (const n of [2, 1]) {
      await app.goto(`${hub.origin}/#/apps/11111111-1111-4111-8111-${String(n).padStart(12, "0")}`);
      await expect(app.getByTestId("app-launch-status")).toContainText("wird am Rechner des Hubs geöffnet");
      await pin.click();
    }
    await app.getByRole("button", { name: /Offene Fenster \(2\)/ }).click();
    const switcher = app.getByRole("dialog", { name: "Fenster" });
    const kopf = (name: string) => switcher.locator(".pw-card:not(.main)", { hasText: name }).locator(".pw-card-head");
    await expect(kopf("Google Maps").locator("img.launcher-icon")).toHaveCount(1);
    await expect(kopf("Google Maps").locator("svg.tab-icon")).toHaveCount(0);
    await expect(kopf("Excalidraw").locator("img.launcher-icon")).toHaveCount(0);
    await expect(kopf("Excalidraw").locator("svg.tab-icon")).toHaveCount(1);
    await shot(app, "7-handy-fensterkarte");
  });

  test("AC-P125-8: ohne Starter am Rechner des Hubs bietet die Übernahme nichts und sagt warum", async ({ app }) => {
    await stubLauncher(app, { available: false, reason: "no-launcher" });
    await dockGo(app, "Einstellungen");
    const section = app.getByTestId("apps-settings");
    await section.getByRole("button", { name: "Vom Starter übernehmen" }).click();
    await expect(picker(app).getByRole("alert")).toHaveText("Der Rechner des Hubs hat keinen Starter: Dort lässt sich keine App öffnen.");
    await expect(picker(app).getByTestId("launcher-list")).toHaveCount(0);
    await expect(picker(app).getByRole("button", { name: "Ausgewählte übernehmen" })).toHaveCount(0);
  });

  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("AC-P125-6: am PC startet der Tipp auf den Menüeintrag in der Leiste unter „Apps“ @desktop", async ({ app }) => {
      const starts = await stubLauncher(app, LAUNCHER);
      await seedDesktopApps(app, [["Excalidraw", "zen"]]);
      await app.reload();
      // Ohne Symbol im Starter zeigt die Leiste das der Liste, keins aus dem Netz.
      await expect(app.locator('nav.sidebar [data-area="apps"] svg.tab-icon')).toHaveCount(1);
      await expect(app.locator('nav.sidebar [data-area="apps"] img.launcher-icon')).toHaveCount(0);
      await app.locator('nav.sidebar [data-area="apps"]').getByRole("button", { name: "Excalidraw" }).click();
      await expect(app.getByTestId("app-launch-status")).toContainText("„Excalidraw“ wird am Rechner des Hubs geöffnet");
      await recorded(starts).toEqual(["POST /api/apps/desktop/zen/start"]);
      await shot(app, "6-pc-leiste");
    });
  });
});
