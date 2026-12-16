import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * BUG-0409: Handy quer (Breite ab 700 px, Höhe bis 520 px) — Glocke und Suche sind treffbar,
 * die Navigation belegt nur ihre eigene Fläche (nicht die Kopfzeile). Gemessen mit
 * elementFromPoint auf der Mitte von Glocke und Suche.
 */
const SIZES: Array<[number, number]> = [
  [844, 390],
  [915, 412],
];
const ZOOMS = [1, 1.3, 2];

interface Treffer {
  name: string;
  box: { x: number; y: number; w: number; h: number };
  trifft: string;
}

interface Kopf {
  unten: number;
  dockOben: number;
  treffer: Treffer[];
}

async function miss(page: Page): Promise<Kopf> {
  return page.evaluate(() => {
    const beschreiber = (el: Element | null) =>
      !el ? "nichts" : `${el.tagName.toLowerCase()}${el.classList.length ? "." + [...el.classList].join(".") : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}`;
    const topbar = document.querySelector(".topbar")!.getBoundingClientRect();
    return {
      unten: Math.round(topbar.bottom),
      dockOben: Math.round(document.querySelector(".dock-stack")!.getBoundingClientRect().top),
      treffer: (["Benachrichtigungen", /Suchen/] as const).flatMap((kennung) => {
        const el = [...document.querySelectorAll<HTMLElement>(".topbar button")].find((b) => (typeof kennung === "string" ? b.getAttribute("aria-label") === kennung : kennung.test(b.getAttribute("aria-label") ?? "")));
        if (!el) return [{ name: String(kennung), box: { x: 0, y: 0, w: 0, h: 0 }, trifft: "fehlt" }];
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return [{ name: el.getAttribute("aria-label")!, box: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }, trifft: hit && el.contains(hit) ? "selbst" : beschreiber(hit) }];
      }),
    };
  });
}

for (const touch of [false, true]) {
  test.describe(`Handy quer: Glocke und Suche treffbar ${touch ? "(Touch)" : "(Maus)"}`, () => {
    if (touch) test.use({ hasTouch: true, isMobile: true });
    for (const [w, h] of SIZES) {
      for (const zoom of ZOOMS) {
        test(`${w}×${h}, Zoom ${zoom} @desktop`, async ({ app }) => {
          // Die Maße setzt die Spec selbst (setViewportSize, uiScale); Touch misst die eigene Describe-Gruppe.
          test.skip(test.info().project.name !== "desktop", "misst im Desktop-Projekt mit gesetztem Viewport");
          await app.setViewportSize({ width: w, height: h });
          await app.evaluate((z) => {
            if (z === 1) localStorage.removeItem("ancientvoid.uiScale");
            else localStorage.setItem("ancientvoid.uiScale", String(z));
          }, zoom);
          await app.reload();
          // Die Navigation mountet mit den geladenen Einstellungen — auf den Messstand warten.
          await expect(app.locator(".dock-stack")).toBeAttached();
          const k = await miss(app);
          for (const t of k.treffer) expect(t.trifft, `${w}×${h} Zoom ${zoom}: „${t.name}“ treffbar (${t.box.x},${t.box.y} ${t.box.w}×${t.box.h})`).toBe("selbst");
          expect(k.dockOben, `${w}×${h} Zoom ${zoom}: Navigation beginnt unter der Kopfzeile`).toBeGreaterThanOrEqual(k.unten);
        });
      }
    }
  });
}
