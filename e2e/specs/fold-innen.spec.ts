import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * BUG-0444: Galaxy Z Fold 7, Innendisplay aufgeklappt.
 *
 * Quelle der Größe: Samsung-Specsseite (SM-F966B) nennt für das Hauptdisplay 2184x1968 px
 * (8", QXGA+). Die App behandelt den Fold innen selbst als 832 px breit (Kommentar in
 * 41-tablet.css); im Verhältnis des Panels ergibt das 832x923 CSS-Pixel — genau dieser
 * Viewport hier. Die Kachel-Entscheidung las `window.innerHeight / 2 < 800`: auf jedem
 * Fenster unter 1600 px wahr, also auf dem Fold immer. In den gestapelten Layouts
 * („Zwei übereinander", „Vier als Raster") gab es deshalb gar kein Chatfeld — nur einen
 * 32 px schmalen Auslöser mitten in einer fremden Symbolzeile.
 *
 * Gemessen am laufenden Hub (rot = Bundle ohne Fix, grün = mit Fix), 832x923, Layout
 * „Zwei übereinander":
 *   rot:   .composer-input 0 Treffer, Auslöser 32 px hoch, Verlauf 80 px
 *   grün:  .composer-input 1 Treffer, 44 px hoch, getroffbar, Verlauf 80 px
 */
const FOLD_INNEN = { width: 832, height: 923 };

/** Maschinenlesbarer Zustand des Chatfelds: da, im Bild, und wirklich treffer. */
const chatfeld = (app: Page) =>
  app.evaluate(`(() => {
    const felder = [...document.querySelectorAll(".composer-input")].map((feld) => {
      const b = feld.getBoundingClientRect();
      const oben = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return {
        hoehe: Math.round(b.height),
        imBild: b.top >= 0 && b.bottom <= innerHeight + 1,
        treffer: oben === feld || feld.contains(oben),
      };
    });
    return {
      anzahl: felder.length,
      felder,
      ueberlauf: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`) as Promise<{ anzahl: number; felder: { hoehe: number; imBild: boolean; treffer: boolean }[]; ueberlauf: number }>;

const layoutWaehlen = async (app: Page, label: string) => {
  await app.getByRole("button", { name: label, exact: true }).click();
  await app.waitForTimeout(400);
};

test.describe("Galaxy Z Fold 7, Innendisplay 832x923 (BUG-0444)", () => {
  test("gestapelte Layouts behalten ein anklickbares Chatfeld", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort", 20_000);
    await app.setViewportSize(FOLD_INNEN);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".tile-bar")).toBeVisible();

    for (const label of ["Zwei übereinander", "Vier als Raster"]) {
      await layoutWaehlen(app, label);
      const zustand = await chatfeld(app);
      expect(zustand.anzahl, `Layout „${label}": kein Chatfeld`).toBeGreaterThanOrEqual(1);
      for (const feld of zustand.felder) {
        expect(feld.imBild, `Layout „${label}": Chatfeld liegt außerhalb des Bildschirms`).toBe(true);
        expect(feld.treffer, `Layout „${label}": etwas liegt über dem Chatfeld`).toBe(true);
        expect(feld.hoehe, `Layout „${label}": Chatfeld ist zu flach zum Tippen`).toBeGreaterThanOrEqual(40);
      }
      expect(zustand.ueberlauf, `Layout „${label}": horizontaler Überlauf`).toBe(0);
    }
  });

  test("im Chatfeld lässt sich auf dem Fold tippen", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort", 20_000);
    await app.setViewportSize(FOLD_INNEN);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await layoutWaehlen(app, "Zwei übereinander");

    const feld = app.locator(".composer-input").first();
    await expect(feld).toBeVisible();
    await feld.click();
    await feld.fill("Aufgeklappt getippt");
    await expect(feld).toHaveValue("Aufgeklappt getippt");
    await expect(app.getByRole("button", { name: "Senden" })).toBeEnabled();
  });
});