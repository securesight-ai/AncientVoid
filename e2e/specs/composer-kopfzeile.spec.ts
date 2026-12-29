import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P119 T119.2 (AC-P119-1): Modus, Modell, Einmalwahl „Nur diese Nachricht“ und der Verlauf
 * stehen in einer Zeile über dem Eingabefeld — am Handy ohne sichtbare Beschriftung (die Namen
 * bleiben für Bildschirmleser und Werkzeuge), am PC mit. Jedes Bedienelement bleibt bedienbar: am
 * Handy eine Tippfläche von mindestens 44 × 44 px, am PC mindestens 30 px hoch (`--target`, 00-tokens.css).
 */
interface Kasten {
  top: number;
  bottom: number;
  left: number;
  right: number;
  w: number;
  h: number;
}

async function kopfzeile(app: Page): Promise<{ felder: Kasten[]; verlauf: Kasten | null; eingabe: Kasten | null; composer: Kasten | null }> {
  return app.evaluate(`(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      felder: [...document.querySelectorAll('.session-configure select')].map(box),
      verlauf: box(document.querySelector('.composer-history-bar .history-toggle')),
      eingabe: box(document.querySelector('.composer-input')),
      composer: box(document.querySelector('.composer')),
    };
  })()`) as Promise<{ felder: Kasten[]; verlauf: Kasten | null; eingabe: Kasten | null; composer: Kasten | null }>;
}

async function sessionMitAllenWahlen(hub: TestHub): Promise<string> {
  const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
  await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
  return id;
}

for (const [form, breite, hoehe, beschriftung, minHoehe] of [
  ["Handy", 390, 844, false, 44],
  ["PC", 1440, 900, true, 30],
] as const) {
  test.describe(`Composer-Kopfzeile am ${form} (EPIC-P119 T119.2)`, () => {
    test.use({ viewport: { width: breite, height: hoehe } });

    test("Modus, Modell, Effort, Einmalwahl und Verlauf teilen sich eine Zeile über dem Eingabefeld", async ({ app, hub }) => {
      const id = await sessionMitAllenWahlen(hub);
      await app.goto(`${hub.origin}/#/sessions/${id}`);
      await app.locator(".dock-actions .composer-input").first().focus();
      await expect(app.getByLabel("Modus")).toBeVisible();
      await expect(app.getByLabel("Modell", { exact: true })).toBeVisible();
      await expect(app.getByLabel("Nur diese Nachricht")).toBeVisible();
      await expect(app.getByTestId("composer-history-toggle")).toContainText(/Verlauf · 1/);

      const { felder, verlauf, eingabe, composer } = await kopfzeile(app);
      expect(felder).toHaveLength(4); // Modus, Modell, Effort (ADR-0158), Einmalwahl
      expect(verlauf).not.toBeNull();
      expect(eingabe).not.toBeNull();
      expect(composer).not.toBeNull();
      const steuere = [...felder, verlauf!];
      // Eine Zeile: vom obersten bis zum untersten Rand höchstens 48 px (Zeile 44 px plus Toleranz).
      const oben = Math.min(...steuere.map((k) => k.top));
      const unten = Math.max(...steuere.map((k) => k.bottom));
      expect(unten - oben).toBeLessThanOrEqual(48);
      // Bedienfläche: am Handy mindestens 44 × 44 px, am PC mindestens 30 px hoch; keines außerhalb des Composers.
      for (const k of steuere) {
        expect(k.h, `Höhe ${JSON.stringify(k)}`).toBeGreaterThanOrEqual(minHoehe);
        expect(k.w, `Breite ${JSON.stringify(k)}`).toBeGreaterThanOrEqual(44);
        expect(k.left).toBeGreaterThanOrEqual(composer!.left);
        expect(k.right).toBeLessThanOrEqual(composer!.right);
      }
      // Der Verlaufsknopf schließt die Zeile rechts ab, die Felder stehen davor — nichts überdeckt sich.
      for (const k of felder) expect(k.right).toBeLessThanOrEqual(verlauf!.left);
      expect(verlauf!.right).toBeGreaterThanOrEqual(composer!.right - 1);
      // Die Zeile steht über dem Eingabefeld, nicht daneben.
      expect(unten).toBeLessThanOrEqual(eingabe!.top + 1);
      // Beschriftung: am Handy nur im Namen (auf 1 px zusammengefaltet), am PC sichtbar.
      const beschriftungKasten = await app.locator(".session-configure .lb").first().boundingBox();
      expect(beschriftungKasten).not.toBeNull();
      expect(beschriftungKasten!.width <= 1).toBe(!beschriftung);
    });
  });
}
