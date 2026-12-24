import { expect, test } from "../support/fixtures.ts";
import { APP_IDS, DRAW_APP, DRAW_ORIGIN, DRAW_PAGE, EVIL_APP, LINK_APP, LINK_ORIGIN, LOCAL_APP, LOCAL_ORIGIN, LOCAL_PAGE, seed, serveTestOrigins } from "../support/apps.ts";

/** EPIC-P115 T115.3: eine App als Seite (`#/apps/<uuid>`). Ursprünge und Einträge: `support/apps.ts`. */

test.describe("App als Seite (EPIC-P115)", () => {
  test("AC-P115-4: verweigert die Seite den Rahmen, ist „Extern öffnen“ sofort da; ein Link öffnet erst nach dem Klick", async ({ app, hub }) => {
    const hits = serveTestOrigins(app, { frameOptions: "DENY" });
    await seed(app, hub.origin, [DRAW_APP, LINK_APP]);
    await app.goto(`${hub.origin}/#/apps/${APP_IDS.draw}`);
    const page = app.getByTestId("app-page");
    const frame = page.locator("iframe.app-frame");
    await expect(frame).toHaveAttribute("src", `${DRAW_ORIGIN}/`);
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    // Die Seite verweigert den Rahmen: ihr Inhalt steht nicht in ihm, und der Knopf wartet auf nichts.
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
    expect(hits[DRAW_ORIGIN], "die Seite wurde im Rahmen angerufen").toBeGreaterThan(0);

    await app.goto(`${hub.origin}/#/apps/${APP_IDS.link}`);
    const external = app.getByTestId("app-page");
    await expect(external.locator("iframe")).toHaveCount(0);
    expect(hits[LINK_ORIGIN], "kein Abruf vor dem Klick").toBe(0);
    const [popup] = await Promise.all([
      app.context().waitForEvent("page"),
      external.getByRole("button", { name: "Extern öffnen" }).click(),
    ]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe(LINK_APP.url);
    expect(await popup.evaluate(() => window.opener === null), "der neue Tab hat keinen opener").toBe(true);
    expect(hits[LINK_ORIGIN]).toBe(1);
    await popup.close();
  });

  test("eine freigegebene Seite läuft im Rahmen und erfährt die Adresse von AncientVoid nicht", async ({ app, hub }) => {
    const hits = serveTestOrigins(app);
    await seed(app, hub.origin, [DRAW_APP]);
    await app.goto(`${hub.origin}/#/apps/${APP_IDS.draw}`);
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
    const frame = app.getByTestId("app-page").locator("iframe.app-frame");
    await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(hits[DRAW_ORIGIN]).toBe(1);
  });

  test("AC-P115-8: eine App auf diesem Rechner mit Klartext läuft im Rahmen", async ({ app, hub }) => {
    const hits = serveTestOrigins(app);
    await seed(app, hub.origin, [LOCAL_APP]);
    await app.goto(`${hub.origin}/#/apps/${APP_IDS.local}`);
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: LOCAL_PAGE })).toBeVisible();
    await expect(app.getByTestId("app-page").locator("iframe.app-frame")).toHaveAttribute("src", `${LOCAL_ORIGIN}/`);
    expect(hits[LOCAL_ORIGIN]).toBe(1);
  });

  test("AC-P115-5: ein nicht freigegebenes Ziel lädt nichts; ein Ziel in der Adresse öffnet keine Seite", async ({ app, hub }) => {
    const hits = serveTestOrigins(app);
    let dialogs = 0;
    app.on("dialog", (dialog) => { dialogs++; return dialog.dismiss(); });
    await seed(app, hub.origin, [EVIL_APP]);

    await app.goto(`${hub.origin}/#/apps/${APP_IDS.evil}`);
    const page = app.getByTestId("app-page");
    await expect(page.getByRole("alert")).toContainText("Dieser Ursprung ist nicht zum Einbetten freigegeben.");
    await expect(page.locator("iframe")).toHaveCount(0);
    // Der externe Weg bleibt: die Adresse selbst ist gültiges HTTPS.
    await expect(page.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
    expect(hits["https://draw.example.evil"], "kein Abruf an den Nachahmer").toBe(0);
    expect(hits[DRAW_ORIGIN]).toBe(0);

    for (const target of ["https://draw.example.evil", "https://draw.example.evil/zeichnung", "javascript:alert(1)", "obsidian://open?vault=Tagebuch"]) {
      await app.goto(`${hub.origin}/#/apps/${encodeURIComponent(target)}`);
      await expect(app.locator(".app-page > .dashboard"), `${target}: die Übersicht`).toBeVisible();
      await expect(app.getByTestId("app-page"), `${target}: keine App-Seite`).toHaveCount(0);
    }
    expect(dialogs, "kein Ziel aus der Adresse wird ausgeführt").toBe(0);
    expect(hits["https://draw.example.evil"]).toBe(0);

    await app.goto(`${hub.origin}/#/apps/${APP_IDS.gone}`);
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
      await expect(app).toHaveURL(new RegExp(`#/apps/${APP_IDS.draw}$`));
      const card = app.getByRole("region", { name: "Zeichnung", exact: true });
      await expect(card).toBeVisible();
      await expect(app.frameLocator(".tool-pane iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      await expect(card.getByRole("button", { name: "Extern öffnen" })).toBeVisible();
      await card.locator(".tool-pane-close").click();
      await expect(card).toHaveCount(0);
    });
  });
});
