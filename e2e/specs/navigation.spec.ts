import type { Page } from "@playwright/test";
import { test, expect, dockGo } from "../support/fixtures.ts";

/** Der Medien-Hub ohne aktivierten Player: die Seite meldet ehrlich „nicht verfügbar“ — die Reiter
 * aus der Registry belegt media-hub.spec.ts mit der cliamp-Attrappe. */
const medienSeite = (app: Page) => app.locator(".ui-empty").filter({ hasText: "nicht verfügbar" }).first();

test.describe("Navigation, Status und Einstellungen (P1.6)", () => {
  test("Neue Session und Einstellungen sind vom Dock erreichbar @desktop", async ({ app }) => {
    await app.setViewportSize({ width: 1440, height: 900 });
    await app.reload();
    await app.getByRole("button", { name: "Neue Session" }).click();
    const modal = app.getByRole("dialog", { name: "Neue Session" });
    await expect(modal.getByRole("button", { name: "Starten" })).toBeVisible();
    await modal.getByRole("button", { name: "Schließen", exact: true }).click();
    await expect(modal).toHaveCount(0);
    await dockGo(app, "Einstellungen");
    await expect(app.getByText("Erscheinungsbild")).toBeVisible();
    await app.locator(".dock").getByRole("button", { name: "Start", exact: true }).click();
    await expect(app.getByRole("heading", { name: "Noch keine Sessions" })).toBeVisible();
  });

  test("die Status-Seite zeigt jeden Provider mit seinen Fähigkeiten", async ({ app }) => {
    await app.locator(".nyx-button").click();
    await app.locator(".hub-status-details").getByRole("button", { name: "Provider-Status" }).click();
    const opencode = app.locator(".provider-card").filter({ hasText: "opencode" });
    const dummy = app.locator(".provider-card").filter({ hasText: "dummy" });
    // EPIC-P128 T128.7: Version und Fähigkeiten stehen unter „Herkunft der Angaben“.
    await opencode.getByText("Herkunft der Angaben").click();
    await dummy.getByText("Herkunft der Angaben").click();
    await expect(opencode).toContainText("v0.1.0");
    await expect(opencode.getByText("Kosten")).toBeVisible();
    // ADR-0018: functions one by one, and how tools are released.
    await expect(opencode.getByText("Folgeprompt")).toBeVisible();
    await expect(opencode.getByText("Modellwahl")).toBeVisible();
    await expect(opencode.getByText("feste Tool-Liste, ohne Nachfrage")).toBeVisible();
    await expect(dummy.getByText("keine Tools")).toBeVisible();
    await expect(dummy.getByText("Kosten")).toHaveCount(0);
    await expect(dummy).toContainText("Meldet kein Kontingent");
  });

  test("das helle Design bleibt nach einem Reload", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    await app.locator(".segmented").getByRole("button", { name: "Hell" }).click();
    await expect(app.locator("html")).toHaveAttribute("data-theme", "light");
    await app.reload();
    await expect(app.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("die Einstellungen nennen die gefundenen Projekte und den Passkey-Stand", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    await expect(app.getByText("2 Projekte gefunden")).toBeVisible();
    await expect(app.getByText("•••• aktiv")).toBeVisible();
    await expect(app.getByRole("button", { name: "Passkey registrieren" })).toBeVisible();
  });

  // EPIC-P34 T34.1 (AC-P34-1): Voice außerhalb einer Session entfällt, Medien rückt ins Dock, PC in die Einstellungen.
  // Das Voice-Sheet in der Session deckt weiter workspace.spec.ts ab („Sprache“).
  // Nutzerentscheid 21.12.2026: Am Handy stehen Start · Dateibaum · ＋ · Terminal · Mehr im Dock; Sessions und
  // Agenten (Swarms, Fabric, Automationen) liegen mit Wissen, System und Konto im Mehr-Blatt.
  // EPIC-P104 (#775): Die Analyse ist eine eigene Seite (#/analyse, eigener Dock-Eintrag); der Medien-Hub
  // führt die Registry-Reiter. Die Fähigkeits-Chips (.media-caps) stehen seitdem auf der Analyse.
  test("AC-P34-1: das Dock führt Medien statt Voice, die Kopfzeile nur Befehl und Status @desktop", async ({ app, isMobile }) => {
    const labels = isMobile
      ? ["Start", "Dateibaum", "Terminal", "Mehr"]
      : ["Start", "Sessions", "Neue Session", "Suchen", "Projektansicht", "Terminal", "Notizen", "Entwürfe", "System", "Automationen"];
    await expect(app.locator(".dock .lb")).toHaveText(labels);
    await expect(app.locator(".dock").getByRole("button", { name: "Voice" })).toHaveCount(0);
    const head = app.locator(".topbar").first();
    await expect(head.getByRole("button", { name: "Medien" })).toHaveCount(0);
    await expect(head.getByRole("button", { name: "PC", exact: true })).toHaveCount(0);
    await expect(head.locator(".status-pill .nyx-button")).toBeVisible();
    await dockGo(app, "Medien");
    await expect(app).toHaveURL(/#\/medien$/);
    await expect(medienSeite(app)).toBeVisible();
    await dockGo(app, "Analyse");
    await expect(app).toHaveURL(/#\/analyse$/);
    await expect(app.locator(".media-caps")).toBeVisible();
  });

  test("AC-P34-1: die Direktlinks #/pc, #/medien und #/analyse funktionieren weiter", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/pc`);
    await expect(app.locator("[data-testid=desktop-setup], .desktop-head").first()).toBeVisible();
    await app.goto(`${hub.origin}/#/medien`);
    await expect(medienSeite(app)).toBeVisible();
    await app.goto(`${hub.origin}/#/analyse`);
    await expect(app.locator(".media-caps")).toBeVisible();
  });

  // BUG-0359: Die Grundregel des Handydocks bricht um. In der Spalte der PC-Sidebar wurden daraus bei
  // 17 Einträgen und 800 px Fensterhöhe drei Spalten: Die Einträge lagen verdeckt rechts der Leiste,
  // und nach einem Klick auf einen Eintrag stand „Sidebar minimieren“ außerhalb des Bilds.
  test("BUG-0359: die Sidebar bleibt bei vielen Einträgen und 800 px Höhe eine Spalte @desktop", async ({ app }) => {
    await app.setViewportSize({ width: 1280, height: 800 });
    // Alle Einträge eingeblendet: die Vorgabe allein füllt die Leiste nicht (EPIC-P128 T128.2).
    await app.evaluate(() => localStorage.setItem("ancientvoid.sidebar.v1", JSON.stringify({ v: 2, order: ["dashboard"], hidden: [] })));
    await app.reload();
    const rail = (await app.locator(".split-list .dock-stack").boundingBox())!;
    const outside = await app.locator(".sidebar button.dock-item").evaluateAll((buttons, bar) =>
      buttons
        .filter((button) => {
          const r = button.getBoundingClientRect();
          return r.left < bar.left - 1 || r.right > bar.right + 1;
        })
        .map((button) => button.getAttribute("aria-label") ?? button.textContent ?? ""), { left: rail.x, right: rail.x + rail.width });
    expect(outside, "Knöpfe der Sidebar außerhalb der Leiste").toEqual([]);
    // Die Einträge scrollen in der Leiste, statt umzubrechen: der letzte bleibt erreichbar.
    await app.locator(".sidebar-entries").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(app.locator(".sidebar").getByRole("button", { name: "Entwürfe", exact: true })).toBeInViewport();
    // „Am PC eintippen“ steht seit dem Eintrag „System“ nicht mehr einzeln in der Leiste; zuletzt kommt die Analyse.
    await expect(app.locator(".sidebar").getByRole("button", { name: "Analyse", exact: true })).toBeInViewport();
    await expect(app.locator(".sidebar").getByRole("button", { name: "Sidebar konfigurieren", exact: true })).toBeInViewport();
  });
});
