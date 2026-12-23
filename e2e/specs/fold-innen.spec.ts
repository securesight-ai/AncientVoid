import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * BUG-0444: Galaxy Z Fold 7, Innendisplay aufgeklappt.
 *
 * Quelle der Größe: Samsung nennt 2184x1968 px (8", QXGA+) für das Hauptdisplay
 * (https://www.samsung.com/de/smartphones/galaxy-z-fold7/specs/). Die App behandelt den Fold
 * innen selbst als 832 px breit (Kommentar in 41-tablet.css); im Panel-Verhältnis 1968:2184
 * ergibt das 832x923 CSS-Pixel.
 *
 * Befund: In den gestapelten Layouts startet die Steuerung gefaltet (P18-Premortem 3 —
 * bestehende Absicherung in workspace-tiles.spec.ts, die bleibt gültig). Das Chatfeld ist
 * dann nicht sichtbar, und der einzige Weg zurück war ein 32 px hoher Balken mit einem
 * alleinigen ▴ mitten in einer Symbolzeile (👁 ✕ ▴). Gemessen: „Steuerung einblenden" 32 px,
 * ohne Beschriftung; ein Nutzer finder ihn nicht.
 *
 * Fix: Der Balken heißt jetzt, was er tut, und ist auf Berührung 44 px hoch. Dieser Spec
 * fährt den ganzen Weg: Kachel wählen → Balken antippen → Chatfeld ist im Bild, getroffbar
 * und benutzbar.
 */
const FOLD_INNEN = { width: 832, height: 923 };

/** Maschinenlesbarer Zustand: gibt es einen Auslöser, wie groß, und liegt ein Chatfeld im Bild. */
const zustand = (app: Page) =>
  app.evaluate(`(() => {
    const knopf = [...document.querySelectorAll("button")].find((b) =>
      /Steuerung einblenden|Show controls/.test(b.getAttribute("aria-label") || ""));
    const kb = knopf ? knopf.getBoundingClientRect() : null;
    const feld = document.querySelector(".composer-input");
    const fb = feld ? feld.getBoundingClientRect() : null;
    const oben = fb ? document.elementFromPoint(fb.x + fb.width / 2, fb.y + fb.height / 2) : null;
    return {
      grob: Boolean(knopf),
      knopfHoehe: kb ? Math.round(kb.height) : 0,
      knopfText: knopf ? (knopf.textContent || "").trim() : "",
      feldDa: Boolean(feld),
      feldImBild: fb ? fb.top >= 0 && fb.bottom <= innerHeight + 1 : false,
      feldGetroffbar: fb ? oben === feld || feld.contains(oben) : false,
      beruehrung: matchMedia("(pointer: coarse)").matches,
      ueberlauf: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`) as Promise<{ grob: boolean; knopfHoehe: number; knopfText: string; feldDa: boolean; feldImBild: boolean; feldGetroffbar: boolean; beruehrung: boolean; ueberlauf: number }>;

const layoutWaehlen = async (app: Page, label: string) => {
  await app.getByRole("button", { name: label, exact: true }).click();
  await app.waitForTimeout(400);
};

test.describe("Galaxy Z Fold 7, Innendisplay 832x923 (BUG-0444)", () => {
  for (const label of ["Zwei übereinander", "Vier als Raster"]) {
    test(`„${label}": das Chatfeld ist mit einem Tipp erreichbar`, async ({ app, hub }) => {
      const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
      await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort", 20_000);
      await app.setViewportSize(FOLD_INNEN);
      await app.goto(`${hub.origin}/#/sessions/${id}`);
      await expect(app.locator(".tile-bar")).toBeVisible();
      await layoutWaehlen(app, label);

      const vor = await zustand(app);
      expect(vor.ueberlauf, "horizontaler Überlauf").toBe(0);
      // Der Auslöser muss da sein und sich selbst erklären — kein alleinstehendes ▴.
      expect(vor.grob, `Layout „${label}": kein Auslöser zum Chat`).toBe(true);
      expect(vor.knopfText, `Layout „${label}": Auslöser ohne Beschriftung`).toMatch(/Steuerung einblenden|Show controls/);
      if (vor.beruehrung) {
        expect(vor.knopfHoehe, `Layout „${label}": Auslöser unter der 44-px-Regel`).toBeGreaterThanOrEqual(44);
      }

      // Ein Tipp — danach ist das Chatfeld im Bild und getroffbar.
      await app.getByRole("button", { name: "Steuerung einblenden" }).first().click();
      await expect(app.locator(".composer-input").first()).toBeVisible();
      const nach = await zustand(app);
      expect(nach.feldDa, `Layout „${label}": kein Chatfeld nach dem Tipp`).toBe(true);
      expect(nach.feldImBild, `Layout „${label}": Chatfeld außerhalb des Bildschirms`).toBe(true);
      expect(nach.feldGetroffbar, `Layout „${label}": etwas liegt über dem Chatfeld`).toBe(true);
      expect(nach.ueberlauf).toBe(0);
    });
  }

  test("auf dem Fold ist im Chatfeld getippt werden", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort", 20_000);
    await app.setViewportSize(FOLD_INNEN);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await layoutWaehlen(app, "Zwei übereinander");

    const feld = app.locator(".composer-input").first();
    if (!(await feld.count())) {
      await app.getByRole("button", { name: "Steuerung einblenden" }).first().click();
    }
    await expect(feld).toBeVisible();
    await feld.click();
    await feld.fill("Aufgeklappt getippt");
    await expect(feld).toHaveValue("Aufgeklappt getippt");
    await expect(app.getByRole("button", { name: "Senden" })).toBeEnabled();
  });
});