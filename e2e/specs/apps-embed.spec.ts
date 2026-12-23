import type { Page } from "@playwright/test";
import { E2E_EMBED_ORIGIN, expect, test } from "../support/fixtures.ts";

/**
 * EPIC-P115 T115.3: eine App als Seite (`#/apps/<uuid>`). `https://draw.example` ist im E2E-Bau zum Einbetten
 * freigegeben (`e2e/support/global-setup.ts`), `https://draw.example.evil` nicht. Beide liefert `context.route`
 * aus, ohne Server und Port (Muster: zugaenge-hinweis.spec.ts); gezählt wird jeder Abruf, auch aus einem Rahmen
 * oder einem neuen Tab.
 */
const DRAW = E2E_EMBED_ORIGIN;
const EVIL = "https://draw.example.evil";
const LINK = "https://link.example";
const DRAW_PAGE = `Seite von ${DRAW}`;
const IDS = {
  draw: "1f0c7a52-6c3e-4b8d-9a21-0d5f4e3c2b10",
  evil: "2a9b3c41-8d7e-4f60-b153-92c8e0a6d4f7",
  link: "3b8d2e70-9c6f-4a15-8e47-1d3f9b5c0a22",
  gone: "4c9e3d81-0d5a-4b26-9f58-2e4d0c7b1f33",
};

type StoredApp = { id: string; name: string; icon: string; visible: boolean } & (
  | { kind: "external"; url: string }
  | { kind: "embed"; template: "excalidraw"; url: string }
);

const DRAW_APP: StoredApp = { id: IDS.draw, name: "Zeichnung", icon: "browser", visible: true, kind: "embed", template: "excalidraw", url: `${DRAW}/` };
const EVIL_APP: StoredApp = { id: IDS.evil, name: "Nachahmer", icon: "browser", visible: true, kind: "embed", template: "excalidraw", url: `${EVIL}/` };
const LINK_APP: StoredApp = { id: IDS.link, name: "Doku", icon: "browser", visible: true, kind: "external", url: `${LINK}/` };

/** Liefert jede der drei Test-Ursprünge als eigene Seite; `frameOptions` legt fest, ob sie sich einbetten lässt. */
function serveTestOrigins(app: Page, frameOptions?: "DENY"): Record<string, number> {
  const hits: Record<string, number> = { [DRAW]: 0, [EVIL]: 0, [LINK]: 0 };
  void app.context().route(/^https:\/\/(draw\.example|draw\.example\.evil|link\.example)\//, (route) => {
    const origin = new URL(route.request().url()).origin;
    hits[origin] = (hits[origin] ?? 0) + 1;
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      ...(frameOptions ? { headers: { "x-frame-options": frameOptions } } : {}),
      body: `<!doctype html><title>${origin}</title><h1>Seite von ${origin}</h1>`,
    });
  });
  return hits;
}

async function seed(app: Page, origin: string, entries: StoredApp[]): Promise<void> {
  await app.evaluate((list) => localStorage.setItem("ancientvoid.apps.v1", JSON.stringify({ version: 1, entries: list })), entries);
  await app.goto(`${origin}/`);
  await app.reload();
}

test.describe("App als Seite (EPIC-P115)", () => {
  test("AC-P115-4: verweigert die Seite den Rahmen, ist „Extern öffnen“ sofort da; ein Link öffnet erst nach dem Klick", async ({ app, hub }) => {
    const hits = serveTestOrigins(app, "DENY");
    await seed(app, hub.origin, [DRAW_APP, LINK_APP]);
    await app.goto(`${hub.origin}/#/apps/${IDS.draw}`);
    const page = app.getByTestId("app-page");
    const frame = page.locator("iframe.app-frame");
    await expect(frame).toHaveAttribute("src", `${DRAW}/`);
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    // Die Seite verweigert den Rahmen: ihr Inhalt steht nicht in ihm, und der Knopf wartet auf nichts.
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
    expect(hits[DRAW], "die Seite wurde im Rahmen angerufen").toBeGreaterThan(0);

    await app.goto(`${hub.origin}/#/apps/${IDS.link}`);
    const external = app.getByTestId("app-page");
    await expect(external.locator("iframe")).toHaveCount(0);
    expect(hits[LINK], "kein Abruf vor dem Klick").toBe(0);
    const [popup] = await Promise.all([
      app.context().waitForEvent("page"),
      external.getByRole("button", { name: "Extern öffnen" }).click(),
    ]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(`${LINK}/`);
    expect(await popup.evaluate(() => window.opener === null), "der neue Tab hat keinen opener").toBe(true);
    expect(hits[LINK]).toBe(1);
    await popup.close();
  });

  test("eine freigegebene Seite läuft im Rahmen und erfährt die Adresse von AncientVoid nicht", async ({ app, hub }) => {
    const hits = serveTestOrigins(app);
    await seed(app, hub.origin, [DRAW_APP]);
    await app.goto(`${hub.origin}/#/apps/${IDS.draw}`);
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
    const frame = app.getByTestId("app-page").locator("iframe.app-frame");
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(hits[DRAW]).toBe(1);
  });

  test("AC-P115-5: ein nicht freigegebenes Ziel lädt nichts; ein Ziel in der Adresse öffnet keine Seite", async ({ app, hub }) => {
    const hits = serveTestOrigins(app);
    let dialogs = 0;
    app.on("dialog", (dialog) => { dialogs++; return dialog.dismiss(); });
    await seed(app, hub.origin, [EVIL_APP]);

    await app.goto(`${hub.origin}/#/apps/${IDS.evil}`);
    const page = app.getByTestId("app-page");
    await expect(page.getByRole("alert")).toContainText("Dieser Ursprung ist nicht zum Einbetten freigegeben.");
    await expect(page.locator("iframe")).toHaveCount(0);
    // Der externe Weg bleibt: die Adresse selbst ist gültiges HTTPS.
    await expect(page.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
    expect(hits[EVIL], "kein Abruf an den Nachahmer").toBe(0);
    expect(hits[DRAW]).toBe(0);

    for (const target of [EVIL, `${EVIL}/zeichnung`, "javascript:alert(1)", "obsidian://open?vault=Tagebuch"]) {
      await app.goto(`${hub.origin}/#/apps/${encodeURIComponent(target)}`);
      await expect(app.locator(".app-page > .dashboard"), `${target}: die Übersicht`).toBeVisible();
      await expect(app.getByTestId("app-page"), `${target}: keine App-Seite`).toHaveCount(0);
    }
    expect(dialogs, "kein Ziel aus der Adresse wird ausgeführt").toBe(0);
    expect(hits[EVIL]).toBe(0);

    await app.goto(`${hub.origin}/#/apps/${IDS.gone}`);
    await expect(app.getByTestId("app-page").getByRole("alert")).toContainText("Diese App ist nicht mehr eingerichtet.");
    await app.locator(".dock").getByRole("button", { name: "Start", exact: true }).click();
    await expect(app.locator(".app-page > .dashboard")).toBeVisible();
  });

  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("die Leiste führt die sichtbaren Apps im eigenen Bereich; ein Klick öffnet die Karte @desktop", async ({ app, hub }) => {
      serveTestOrigins(app);
      await seed(app, hub.origin, [DRAW_APP, { ...LINK_APP, visible: false }]);
      const rail = app.locator('nav.sidebar [data-area="apps"]');
      await expect(rail.getByRole("button")).toHaveText(["Zeichnung"]);
      await rail.getByRole("button", { name: "Zeichnung" }).click();
      await expect(app).toHaveURL(new RegExp(`#/apps/${IDS.draw}$`));
      const card = app.getByRole("region", { name: "Zeichnung", exact: true });
      await expect(card).toBeVisible();
      await expect(app.frameLocator(".tool-pane iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      await expect(card.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
      await card.locator(".tool-pane-close").click();
      await expect(card).toHaveCount(0);
    });
  });
});
