import type { Locator, Page } from "@playwright/test";
import { dockGo, enableAutoTiling, expect, test } from "../support/fixtures.ts";
import { APP_IDS, DRAW_APP, DRAW_ORIGIN, DRAW_PAGE, LINK_APP, seed, serveTestOrigins } from "../support/apps.ts";

/**
 * EPIC-P115 T115.4: eine App im eigenen Fenster. Einbettungen öffnen von der Seite aus ein Fenster; die Quelle
 * bleibt, bis die Nutzerin entscheidet (AC-P115-1). Ein blockiertes Fenster lässt die Seite offen (AC-P115-6).
 * Nachrichten der eingebetteten Seite erreichen die Fensterliste nicht (AC-P115-5).
 */
const OPEN_WINDOW = "In eigenem Fenster öffnen";

async function openCard(app: Page, hub: { origin: string }): Promise<Locator> {
  await seed(app, hub.origin, [DRAW_APP]);
  await app.goto(`${hub.origin}/#/apps/${APP_IDS.draw}`);
  const card = app.getByRole("region", { name: "Zeichnung", exact: true });
  await expect(app.frameLocator(".tool-pane iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
  return card;
}

test.describe("App im eigenen Fenster (EPIC-P115)", () => {
  test.describe("Desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("AC-P115-1: die Quelle bleibt bis zur Entscheidung; der zweite Klick holt das Fenster nach vorn; Rückkehr bindet sie neu ein @desktop", async ({ app, hub }) => {
      const hits = serveTestOrigins(app);
      const card = await openCard(app, hub);

      const [own] = await Promise.all([app.context().waitForEvent("page"), card.getByRole("button", { name: OPEN_WINDOW }).click()]);
      await own.waitForLoadState();
      await expect(own).toHaveURL(new RegExp(`window=1#/apps/${APP_IDS.draw}$`));
      await expect(own.locator(".popout-title")).toContainText("Zeichnung");
      await expect(own.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      // Die Quelle bleibt und fragt: nichts wird von selbst entfernt, und im Fenster entsteht kein zweites.
      await expect(card.getByTestId("app-window-note")).toBeVisible();
      await expect(card.locator("iframe.app-frame")).toHaveCount(1);
      await expect(own.getByRole("button", { name: OPEN_WINDOW })).toHaveCount(0);

      const loadsBeforeSecond = hits[DRAW_ORIGIN] ?? 0;
      await card.getByRole("button", { name: OPEN_WINDOW }).click();
      await expect(card.getByTestId("app-window-notice")).toHaveText("Das Fenster war schon offen und ist jetzt im Vordergrund.");
      expect(app.context().pages().filter((page) => page !== app), "kein zweites Fenster").toHaveLength(1);
      expect(hits[DRAW_ORIGIN], "das offene Fenster lädt nichts neu").toBe(loadsBeforeSecond);

      // Rückkehr: das Fenster schließt sich, die Quelle liest den gespeicherten Stand neu.
      const loadsBeforeReturn = hits[DRAW_ORIGIN] ?? 0;
      const closed = own.waitForEvent("close");
      await card.getByRole("button", { name: "Hier weiter, Fenster schließen" }).click();
      await closed;
      await expect(card.getByTestId("app-window-note")).toHaveCount(0);
      await expect.poll(() => hits[DRAW_ORIGIN]).toBeGreaterThan(loadsBeforeReturn);
      await expect(app.frameLocator(".tool-pane iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
    });

    test("die Entscheidung „Im Fenster weiter“ gibt die Quelle frei @desktop", async ({ app, hub }) => {
      serveTestOrigins(app);
      const card = await openCard(app, hub);
      const [own] = await Promise.all([app.context().waitForEvent("page"), card.getByRole("button", { name: OPEN_WINDOW }).click()]);
      await own.waitForLoadState();
      await expect(card.getByTestId("app-window-note")).toBeVisible();
      await card.getByRole("button", { name: "Im Fenster weiter, diese Ansicht schließen" }).click();
      await expect(card).toHaveCount(0);
      await expect(own.locator(".popout-title")).toContainText("Zeichnung");
      await own.close();
    });

    test("AC-P115-6: blockiert der Browser das Fenster, bleibt die Seite offen und ein neuer Versuch gelingt @desktop", async ({ app, hub }) => {
      serveTestOrigins(app);
      const card = await openCard(app, hub);
      // Der Browser verweigert das Fenster; `open` ist ein eigenes Property und wird am Ende zurückgegeben.
      await app.evaluate(() => {
        const w = window as Window & { avOpen?: typeof window.open };
        w.avOpen = w.open;
        w.open = () => null;
      });
      await card.getByRole("button", { name: OPEN_WINDOW }).click();
      await expect(card.getByTestId("app-window-notice")).toHaveText("Der Browser hat das Fenster blockiert. Die App bleibt hier offen — versuche es erneut.");
      await expect(card.locator("iframe.app-frame")).toHaveCount(1);
      await expect(card.getByTestId("app-window-note")).toHaveCount(0);
      expect(app.context().pages()).toHaveLength(1);

      await app.evaluate(() => {
        const w = window as Window & { avOpen?: typeof window.open };
        if (w.avOpen) w.open = w.avOpen;
      });
      const [own] = await Promise.all([app.context().waitForEvent("page"), card.getByRole("button", { name: OPEN_WINDOW }).click()]);
      await own.waitForLoadState();
      await expect(card.getByTestId("app-window-note")).toBeVisible();
      await expect(card.getByTestId("app-window-notice")).toHaveCount(0);
      await own.close();
    });

    test("AC-P115-5: Nachrichten der eingebetteten Seite erreichen die Fensterliste nicht @desktop", async ({ app, hub }) => {
      serveTestOrigins(app, {
        script: `<script>
          for (const type of ["hello", "bye", "recall", "focus"]) {
            parent.postMessage({ type, id: "gefälscht", target: { kind: "app", appId: "${APP_IDS.draw}" } }, "*");
          }
          parent.postMessage({ type: "ping" }, "*");
          document.body.insertAdjacentHTML("beforeend", "<p id='gefaelscht'>gefälscht</p>");
        </script>`,
      });
      const card = await openCard(app, hub);
      await expect(app.frameLocator("iframe.app-frame").locator("#gefaelscht")).toHaveText("gefälscht");
      // Ein gefälschtes `hello` meldet kein Fenster: die Quelle fragt nichts, und der Klick öffnet neu statt nur zu fokussieren.
      await expect(card.getByTestId("app-window-note")).toHaveCount(0);
      await expect(card.getByTestId("app-window-notice")).toHaveCount(0);
      const [own] = await Promise.all([app.context().waitForEvent("page"), card.getByRole("button", { name: OPEN_WINDOW }).click()]);
      await own.waitForLoadState();
      await expect(card.getByTestId("app-window-note")).toBeVisible();
      await expect(card.getByTestId("app-window-notice")).toHaveCount(0);
      await own.close();
    });

    test("Entfernen und Zielwechsel einer App mit laufendem Editor fragen nach; ein offenes Fenster zählt dabei @desktop", async ({ app, hub }) => {
      serveTestOrigins(app);
      await seed(app, hub.origin, [DRAW_APP]);
      await enableAutoTiling(app);
      // Der Editor läuft als Karte; die Einstellungen öffnen als zweite Karte daneben.
      await app.locator('nav.sidebar [data-area="apps"]').getByRole("button", { name: "Zeichnung" }).click();
      const card = app.getByRole("region", { name: "Zeichnung", exact: true });
      await expect(app.frameLocator(".tool-pane iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      await dockGo(app, "Einstellungen");
      const row = app.getByTestId("apps-settings").locator("[data-app-id]").filter({ hasText: "Zeichnung" });
      const stored = (): Promise<unknown> => app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.apps.v1") ?? "null"));

      await row.getByRole("button", { name: "Entfernen" }).click();
      const remove = app.getByTestId("apps-remove-running");
      await expect(remove).toContainText("hat gerade einen offenen Editor");
      await remove.getByRole("button", { name: "Abbrechen" }).click();
      await expect(remove).toHaveCount(0);
      expect(await stored()).toMatchObject({ entries: [{ name: "Zeichnung", kind: "embed" }] });

      await row.getByRole("button", { name: "Ändern" }).click();
      const form = app.getByTestId("apps-form");
      await form.getByRole("combobox", { name: /^Vorlage/ }).selectOption("weblink");
      await form.getByRole("textbox", { name: /^Ziel/ }).fill(LINK_APP.url);
      await form.getByRole("button", { name: "Speichern" }).click();
      const replace = app.getByTestId("apps-replace-running");
      await expect(replace).toContainText("Das Ziel wechselt bei offenem Editor");
      await replace.getByRole("button", { name: "Abbrechen" }).click();
      expect(await stored()).toMatchObject({ entries: [{ kind: "embed" }] });
      await form.getByRole("button", { name: "Abbrechen" }).click();
      await expect(form).toHaveCount(0);

      // Die Karte gibt die Quelle frei; das offene Fenster hält die App weiter am Laufen.
      const [own] = await Promise.all([app.context().waitForEvent("page"), card.getByRole("button", { name: OPEN_WINDOW }).click()]);
      await own.waitForLoadState();
      await card.getByRole("button", { name: "Im Fenster weiter, diese Ansicht schließen" }).click();
      await expect(card).toHaveCount(0);
      await row.getByRole("button", { name: "Entfernen" }).click();
      await expect(remove).toBeVisible();
      await remove.getByRole("button", { name: "Entfernen" }).click();
      await expect(row).toHaveCount(0);
      expect(await stored()).toMatchObject({ entries: [] });
      await own.close();
    });

    test("das Fenster läuft allein: Direktaufruf, Reload, und es navigiert das Hauptfenster nie @desktop", async ({ app, hub }) => {
      const hits = serveTestOrigins(app);
      await seed(app, hub.origin, [DRAW_APP]);
      const mainUrl = app.url();
      const own = await app.context().newPage();
      await own.goto(`${hub.origin}/?window=1#/apps/${APP_IDS.draw}`);
      await expect(own.locator(".popout-title")).toContainText("Zeichnung");
      await expect(own.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      await expect(own.locator(".dock")).toHaveCount(0);
      await own.reload();
      await expect(own.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
      expect(hits[DRAW_ORIGIN]).toBe(2);
      expect(app.url(), "das Hauptfenster bleibt, wo es war").toBe(mainUrl);
      await own.close();
    });

    test("ein Fenster ohne Eintrag sagt es und bleibt bedienbar @desktop", async ({ app, hub }) => {
      await seed(app, hub.origin, [DRAW_APP]);
      const own = await app.context().newPage();
      await own.goto(`${hub.origin}/?window=1#/apps/${APP_IDS.gone}`);
      await expect(own.locator(".popout-title")).toContainText("Apps");
      await expect(own.getByTestId("app-page").getByRole("alert")).toContainText("Diese App ist nicht mehr eingerichtet.");
      await own.close();
    });
  });

  test("am Handy ist die App-Seite ein eigenes Fenster; der Wechsler zeigt ihren Namen", async ({ app, hub }) => {
    serveTestOrigins(app);
    await seed(app, hub.origin, [DRAW_APP]);
    await app.goto(`${hub.origin}/#/apps/${APP_IDS.draw}`);
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
    await app.getByRole("button", { name: "Als Fenster ablegen" }).click();
    await app.getByRole("button", { name: /Offene Fenster \(1\)/ }).click();
    const switcher = app.getByRole("dialog", { name: "Fenster" });
    await expect(switcher.locator(".pw-card:not(.main)")).toContainText("Zeichnung");
    // Die Karte „App“ führt ins Hauptfenster; das Fenster bleibt liegen (wie in fenster.spec).
    await switcher.locator(".pw-card.main .pw-card-body").click();
    await expect(app.locator(".app-page > .dashboard")).toBeVisible();
    await expect(app).toHaveURL(/#\/$/);
    // Zurück ins Fenster: die App-Seite trägt den Namen ihres Eintrags.
    await app.getByRole("button", { name: /Offene Fenster \(1\)/ }).click();
    await switcher.locator(".pw-card:not(.main) .pw-card-body").click();
    await expect(app).toHaveURL(new RegExp(`#/apps/${APP_IDS.draw}$`));
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
  });

  test("vom Handy aus öffnet der Knopf die App in einem neuen Tab; die Seite bleibt und fragt", async ({ app, hub }) => {
    serveTestOrigins(app);
    await seed(app, hub.origin, [DRAW_APP]);
    await app.goto(`${hub.origin}/#/apps/${APP_IDS.draw}`);
    await expect(app.frameLocator("iframe.app-frame").getByRole("heading", { name: DRAW_PAGE })).toBeVisible();
    const [own] = await Promise.all([
      app.context().waitForEvent("page"),
      app.getByTestId("app-page").getByRole("button", { name: OPEN_WINDOW }).click(),
    ]);
    await own.waitForLoadState();
    await expect(own.locator(".popout-title")).toContainText("Zeichnung");
    await expect(app.getByTestId("app-window-note")).toBeVisible();
    await app.getByRole("button", { name: "Im Fenster weiter, diese Ansicht schließen" }).click();
    await expect(app.locator(".app-page > .dashboard")).toBeVisible();
    await expect(app).toHaveURL(/#\/$/);
    await own.close();
  });
});
