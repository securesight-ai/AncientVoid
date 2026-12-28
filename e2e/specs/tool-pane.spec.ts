import { test, expect, enableAutoTiling, dockGo } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/** EPIC-P34 T34.2: Werkzeugseiten nutzen am Desktop die Detailspalte; jede Seite erhält eine eigene Kachel. */
test.describe("Werkzeugfläche am Desktop (EPIC-P34)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const card = (app: Page, text: string) => app.locator(".split-list .session-card").filter({ hasText: text }).locator(".session-open");

  test("AC-P34-2: Einstellungen, Medien, Analyse, PC und Status erhalten eigene Karten, die Liste bleibt die Sessionliste; Entdeckt ist seit EPIC-P47 ein Übersichtszustand @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Eins" });
    await enableAutoTiling(app);
    // EPIC-P104 (#775): „Medien“ ist der Tab-Hub — ohne aktivierten Player meldet die Karte ehrlich
    // „nicht verfügbar“ (die Reiter belegt media-hub.spec.ts mit Attrappe); die Fähigkeits-Chips der
    // Analyse stehen auf der eigenen Seite „Analyse“.
    for (const [dock, marker] of [
      ["Einstellungen", ".settings-page"],
      ["Medien", ".ui-empty"],
      ["Analyse", ".media-caps"],
    ] as const) {
      await app.locator(".dock").getByRole("button", { name: dock }).click();
      const pane = app.locator(".tile .tool-pane").last();
      await expect(pane).toBeVisible();
      await expect(pane.locator(marker).first()).toBeVisible();
      expect((await pane.boundingBox())!.width).toBeGreaterThan(100);
      // Die Sessionliste links bleibt, was sie ist.
      await expect(app.locator(".split-list .session-card").filter({ hasText: "Aufgabe Eins" })).toBeVisible();
    }
    await app.goto(`${hub.origin}/#/pc`);
    await expect(app.locator(".tool-pane [data-testid=desktop-setup], .tool-pane .desktop-head").first()).toBeVisible();
    await app.goto(`${hub.origin}/#/status`);
    await expect(app.locator(".tool-pane .provider-card").first()).toBeVisible();
    // BUG-0291: „Neu“ ist kein Kachelinhalt mehr — das Modal liegt über den
    // geöffneten Werkzeugen, das Raster bleibt unverändert.
    await app.locator(".dock").getByRole("button", { name: "Neue Session" }).click();
    const neu = app.getByRole("dialog", { name: "Neue Session" });
    await expect(neu).toBeVisible();
    await expect(neu.getByRole("button", { name: "Starten" })).toBeVisible();
    await expect(app.locator(".tile .tool-pane")).toHaveCount(5);
    await app.keyboard.press("Escape");
    await expect(neu).toHaveCount(0);
    await expect(app.locator(".tile .tool-pane")).toHaveCount(5);
  });

  test("BUG-0291: Neue Session als Modal über allem — Starten schließt es von selbst, die Session-Kachel bleibt @desktop", async ({ app }) => {
    await app.locator(".dock").getByRole("button", { name: "Neue Session" }).click();
    const neu = app.getByRole("dialog", { name: "Neue Session" });
    await expect(neu).toBeVisible();
    // Kein Kachelinhalt: das Formular liegt nur im Modal.
    await expect(app.locator(".tile .new-session-form")).toHaveCount(0);
    await expect(neu.getByRole("button", { name: "Starten" })).toBeVisible();
    await neu.getByRole("button", { name: "Starten" }).click();
    // Der Hash springt auf die neue Session, das Raster öffnet sie — und das
    // Modal geht damit von selbst zu.
    await expect(app.locator(".split-detail .session-top-title")).toBeVisible();
    await expect(neu).toHaveCount(0);
    await expect(app.locator(".tile .new-session-form")).toHaveCount(0);
  });

  test("BUG-0291: Esc im verschachtelten Dialog schließt nur diesen, nicht das Modal @desktop", async ({ app }) => {
    await app.locator(".dock").getByRole("button", { name: "Neue Session" }).click();
    const neu = app.getByRole("dialog", { name: "Neue Session" });
    await expect(neu).toBeVisible();
    await neu.getByLabel("Adapter").selectOption("pi");
    await neu.getByRole("button", { name: /Eigenes Modell/ }).click();
    const dialog = app.getByRole("dialog", { name: /Eigenes Modell oder Endpunkt/ });
    await expect(dialog).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // Ohne Esc-Stapel nahm derselbe Tastendruck das Neue-Session-Modal mit.
    await expect(neu).toBeVisible();
  });

  test("BUG-0303: zwei Esc ohne Pause schließen Dialog und Modal — das zweite wird nicht verschluckt @desktop", async ({ app }) => {
    await app.locator(".dock").getByRole("button", { name: "Neue Session" }).click();
    const neu = app.getByRole("dialog", { name: "Neue Session" });
    await expect(neu).toBeVisible();
    await neu.getByLabel("Adapter").selectOption("pi");
    await neu.getByRole("button", { name: /Eigenes Modell/ }).click();
    const dialog = app.getByRole("dialog", { name: /Eigenes Modell oder Endpunkt/ });
    await expect(dialog).toBeVisible();
    // Erst der Fokus im Dialog belegt die Registry des oberen Blatts — das erste
    // Esc trifft sicher den Dialog. Danach kein Wartepunkt: das zweite Esc folgt
    // sofort (Tasten-Wiederholung). Vorher blieb der geschlossene Dialog bis zum
    // Effekt-Aufräumen nach dem nächsten Frame oben auf dem Stapel und schluckte es.
    await expect(dialog.locator("button").first()).toBeFocused();
    await app.keyboard.press("Escape");
    await app.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(neu).toHaveCount(0);
  });

  test("AC-P34-2: Öffnen und Schließen baut keine Kachel-Verbindung neu auf, der Entwurf bleibt @desktop", async ({ app, hub }) => {
    await app.addInitScript(() => {
      const w = window as unknown as { __ws: number };
      w.__ws = 0;
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          w.__ws += 1;
        }
      } as typeof WebSocket;
    });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Eins" });
    await app.reload();
    await card(app, "Aufgabe Eins").click();
    const field = app.locator(".split-detail").getByPlaceholder("Antworten…");
    await field.fill("Entwurf, noch nicht gesendet");
    const before = await app.evaluate(() => (window as unknown as { __ws: number }).__ws);
    expect(before).toBeGreaterThan(0);

    await enableAutoTiling(app);
    await dockGo(app, "Einstellungen");
    await expect(app.locator(".tool-pane")).toBeVisible();
    // Die bisherige Kachel bleibt gemountet und bedienbar.
    await expect(field).toHaveValue("Entwurf, noch nicht gesendet");
    await expect(app.locator(".tile-host")).not.toHaveAttribute("inert", "");
    await app.locator(".tool-pane").getByRole("button", { name: "Schließen" }).click();
    await expect(app.locator(".tool-pane")).toHaveCount(0);
    await expect(field).toHaveValue("Entwurf, noch nicht gesendet");
    await expect(app.locator(".tile-host")).not.toHaveAttribute("inert", "");
    expect(await app.evaluate(() => (window as unknown as { __ws: number }).__ws), "WebSocket-Aufbauten").toBe(before);
  });

  test("Esc schließt die aktive Werkzeugkarte; Session-Öffnen behält andere Karten @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Eins" });
    await enableAutoTiling(app);
    await dockGo(app, "Einstellungen");
    await expect(app.locator(".tool-pane")).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(app.locator(".tool-pane")).toHaveCount(0);
    await dockGo(app, "Notizen");
    await expect(app.locator(".tool-pane")).toBeVisible();
    await card(app, "Aufgabe Eins").click();
    await expect(app.locator(".tool-pane")).toHaveCount(1);
    await expect(app.locator(".split-detail .session-top-title")).toHaveText("Aufgabe Eins");
  });

  test("am Handy bleibt alles eine Seite, es gibt keine Werkzeugfläche", async ({ app }) => {
    await app.setViewportSize({ width: 390, height: 800 });
    await app.reload();
    await dockGo(app, "Einstellungen");
    await expect(app.locator(".tool-pane")).toHaveCount(0);
    await expect(app.getByText("Erscheinungsbild")).toBeVisible();
  });
});

test("P103 Bereiche ordnen die Leiste und blenden Unterseiten auch im Segment aus @desktop", async ({ app }) => {
  await app.setViewportSize({ width: 1440, height: 900 });
  await app.evaluate(() => localStorage.setItem("ancientvoid.sidebar.v1", JSON.stringify({ hidden: ["fabric"], order: ["terminal", "old"] })));
  await app.reload();
  const rail = app.locator(".sidebar");
  // Ein angepasster alter Stand behält seine sichtbare Folge (AC-P128-1): Bereich für Bereich, Terminal vorn im System.
  await expect(rail.locator("[data-sidebar-id]").evaluateAll((all) => all.map((el) => el.getAttribute("data-sidebar-id")))).resolves.toEqual(
    ["dashboard", "sessions", "search", "projects", "new", "swarms", "automationen", "media", "analyse", "vault", "mockups", "terminal", "statistics", "releasenotes", "pentest", "status", "pc", "settings"]);
  await rail.getByRole("button", { name: "Swarms" }).click();
  const segment = app.locator(".tool-pane .area-links").first();
  await expect(segment.getByRole("link")).toHaveText(["Swarms", "Automationen"]);
  await expect(segment.getByRole("link", { name: "Swarms" })).toHaveAttribute("aria-current", "page");
  await segment.getByRole("link", { name: "Automationen" }).click();
  await expect(app.locator('.area-links a[aria-current="page"]').filter({ hasText: "Automationen" })).toBeVisible();
});
