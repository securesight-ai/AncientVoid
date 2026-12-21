import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import { patchCliampState, standIn } from "../support/stand-in.ts";

test.use({ hubOptions: { playerCommand: standIn("cliamp") } });

/**
 * BUG-0354: Der Mini-Player läuft im schmalen Fenster nicht über den rechten Rand der Kopfzeile
 * und unter die Glocke. Er nimmt nur den freien Platz seiner Reihe und lässt dafür Stufe um Stufe
 * nach (data-mini): Titel mit Ellipsis → nur die drei Tasten → Play/Pause plus Lautstärke-Menü →
 * nur Play/Pause → kein Mini. Gemessen mit elementFromPoint auf der Mitte jeder sichtbaren Taste.
 */
const TITLE = "Der schnelle braune Fuchs springt ueber den faulen Hund im Park";

/** Prüfgrößen: Kopfzeilen-Mount (660 × 900), Kachelleisten-Mount (700 × 521), Handy hoch und quer. */
const SIZES: Array<[number, number]> = [
  [660, 900],
  [700, 521],
  [390, 844],
  [844, 390],
  [915, 412],
];
const ZOOMS = [1, 1.3, 2];

/** Handy quer (Breite ≥ 700, Höhe ≤ 520): die Icon-Leiste liegt mit inset 0 über der ganzen Seite —
 * auch ohne Mini sind Glocke und Suche verdeckt. Dort gilt hier nur die Geometrie des Mini. */
const seiteVerdeckt = (w: number, h: number) => w >= 700 && h <= 520;

interface Taste {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Was die Mitte der Taste trifft: der eigene Beschreiber, sonst der des treffernden Elements. */
  trifft: string | null;
}

interface Stand {
  vw: number;
  ueberlauf: boolean;
  /** Reihe, in der der Mini steht: die Kopfzeile oder die Kachelleiste. */
  gefaess: { art: "topbar" | "tile-bar"; x: number; right: number } | null;
  mini: { x: number; right: number; scroll: number; client: number } | null;
  stufe: string | null;
  tasten: Taste[];
  glocke: Taste | null;
}

async function stand(page: Page): Promise<Stand> {
  return page.evaluate(() => {
    const q = (sel: string, root: ParentNode = document) => root.querySelector(sel) as HTMLElement | null;
    const rect = (el: Element) => el.getBoundingClientRect();
    const sichtbar = (el: HTMLElement) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
    const beschreiber = (el: Element | null) =>
      !el ? "nichts" : `${el.tagName.toLowerCase()}${el.classList.length ? "." + [...el.classList].join(".") : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}`;
    const taste = (el: HTMLElement): Taste => {
      const b = rect(el);
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const imBild = cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight;
      const hit = imBild ? document.elementFromPoint(cx, cy) : null;
      return { name: el.getAttribute("aria-label") ?? beschreiber(el), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), trifft: hit && el.contains(hit) ? "selbst" : imBild ? beschreiber(hit) : "außerhalb des Bilds" };
    };
    const mini = q(".media-mini");
    const gefaess = mini?.closest<HTMLElement>(".topbar, .tile-bar") ?? null;
    const html = document.documentElement;
    const glocke = q(".notif-bell");
    return {
      vw: innerWidth,
      ueberlauf: html.scrollWidth > html.clientWidth,
      gefaess: gefaess ? { art: gefaess.classList.contains("tile-bar") ? "tile-bar" : "topbar", x: Math.round(rect(gefaess).x), right: Math.round(rect(gefaess).right) } : null,
      mini: mini && sichtbar(mini) ? { x: Math.round(rect(mini).x), right: Math.round(rect(mini).right), scroll: mini.scrollWidth, client: mini.clientWidth } : null,
      stufe: mini?.dataset.mini ?? null,
      tasten: mini ? [...mini.querySelectorAll<HTMLElement>("button")].filter(sichtbar).map(taste) : [],
      glocke: glocke && sichtbar(glocke) ? taste(glocke) : null,
    };
  });
}

/**
 * Die Zusagen des Fixes für einen gemessenen Stand. In der Kopfzeile endet der Mini vor ihrem rechten
 * Rand und die Glocke steht frei links von ihm; in der Kachelleiste bleibt er in seiner Reihe.
 * `treffer` steht dafür, dass ein Tipp die Seite erreicht.
 */
function pruefe(s: Stand, seite: string, treffer: boolean, w: number, h: number, zoom: number) {
  const wo = `${seite} ${w}×${h} Zoom ${zoom}`;
  // Handy hoch und klein bei 200 %: der Mini beginnt erst mit der Tablet-Stufe (Nutzerauftrag 04.12.).
  if (s.vw <= 639) {
    expect(s.mini, `${wo}: kein Mini-Player am Handy`).toBeNull();
    return;
  }
  expect(s.gefaess, `${wo}: Reihe des Mini vorhanden`).not.toBeNull();
  if (!s.mini) {
    // Reicht der Platz nicht einmal für Play/Pause, gibt es keinen Mini — die Tasten dürfen dann nicht frei im Raum stehen.
    expect(s.tasten, `${wo}: ohne Mini keine Tasten`).toEqual([]);
    return;
  }
  expect(s.ueberlauf, `${wo}: Seite läuft seitlich über`).toBe(false);
  expect(s.mini.x, `${wo}: Mini beginnt in der ${s.gefaess!.art}`).toBeGreaterThanOrEqual(s.gefaess!.x);
  expect(s.mini.right, `${wo}: Mini endet in der ${s.gefaess!.art}`).toBeLessThanOrEqual(s.gefaess!.right);
  expect(s.mini.scroll, `${wo}: Mini schneidet eigene Tasten ab`).toBeLessThanOrEqual(s.mini.client + 1);
  expect(s.tasten.length, `${wo}: Mindestens Play/Pause`).toBeGreaterThan(0);
  expect(s.glocke, `${wo}: Glocke sichtbar`).not.toBeNull();
  // Am Ende der Kopfzeile steht die Glocke links vom Mini — keine Fläche teilen sie sich.
  if (s.gefaess!.art === "topbar") expect(s.glocke!.x + s.glocke!.w, `${wo}: Glocke endet vor dem Mini`).toBeLessThanOrEqual(s.mini.x);
  if (!treffer) return;
  expect(s.glocke!.trifft, `${wo}: Glocke treffbar`).toBe("selbst");
  for (const t of s.tasten) expect(t.trifft, `${wo}: Taste „${t.name}“ treffbar (${t.x},${t.y} ${t.w}×${t.h})`).toBe("selbst");
}

async function spielt(page: Page, hub: { root: string }) {
  await page.getByLabel("YouTube-URL einfügen").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  // BUG-0433: erst die Antwort der Paste abwarten. Der Hub erledigt in diesem Aufruf `open` und den
  // Startjob, und die Attrappe schreibt dabei ihre vorher gelesene Kopie des Zustands zurück. Wer
  // vorher in die Datei schreibt, verliert seine Zeile an dieses Zurückschreiben — der Mini blieb
  // dann trotz frisch geschriebener Datei beim alten Titel stehen.
  const [paste] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === "POST" && res.url().includes("/api/player/paste")),
    page.getByLabel("YouTube-URL einfügen").press("Enter"),
  ]);
  expect(paste.ok(), "Paste vom Hub angenommen").toBe(true);
  await expect(page.getByTestId("media-mini")).toBeAttached({ timeout: 10_000 });
  await patchCliampState(hub, { state: "playing", track: { title: TITLE, artist: "Testinterpret" } });
  await expect(page.locator(".media-mini-title")).toHaveText(new RegExp(TITLE.slice(0, 12)), { timeout: 10_000 });
}

for (const touch of [false, true]) {
  test.describe(`Mini-Player im schmalen Fenster ${touch ? "(Touch)" : "(Maus)"}`, () => {
    if (touch) test.use({ hasTouch: true, isMobile: true });
    for (const [w, h] of SIZES) {
      if (touch && w === 660) continue;
      for (const zoom of ZOOMS) {
        test(`${w}×${h}, Zoom ${zoom} @desktop`, async ({ app, hub }) => {
          // Die Maße setzt die Spec selbst (setViewportSize, uiScale); Touch misst die eigene Describe-Gruppe.
          test.skip(test.info().project.name !== "desktop", "misst im Desktop-Projekt mit gesetztem Viewport");
          test.setTimeout(120_000);
          await app.setViewportSize({ width: w, height: h });
          await app.evaluate((z) => {
            if (z === 1) localStorage.removeItem("ancientvoid.uiScale");
            else localStorage.setItem("ancientvoid.uiScale", String(z));
          }, zoom);
          await app.reload();
          // Per Hash statt Klick: in den kleinen Maßen liegt das Dock über den Reitern der Medien-Seite.
          await app.evaluate(() => {
            location.hash = "#/medien/youtube";
          });
          await spielt(app, hub);
          const treffer = !seiteVerdeckt(w, h);
          let s = await stand(app);
          pruefe(s, "Medien", treffer, w, h, zoom);
          // Stufe „paar“: leiser/lauter stehen im Menü hinter der Lautstärke-Taste und müssen dort ankommen.
          if (treffer && s.stufe === "paar") {
            await app.locator(".media-mini-volume-open").click();
            await expect(app.locator(".media-mini-volume-open")).toHaveAttribute("aria-expanded", "true");
            s = await stand(app);
            for (const name of ["leiser", "lauter"]) expect(s.tasten.find((t) => t.name === name)?.trifft, `${w}×${h} Zoom ${zoom}: „${name}“ im Menü treffbar`).toBe("selbst");
            await app.locator(".media-mini-volume-menu").getByRole("button", { name: "lauter" }).click();
            await expect(app.locator(".media-mini-volume-open")).toHaveAttribute("aria-expanded", "true");
            await app.keyboard.press("Escape");
            await expect(app.locator(".media-mini-volume-open")).toHaveAttribute("aria-expanded", "false");
          }
          // Übersicht: dort trägt die Kopfzeile zusätzlich die Herauslösen-Taste — der engste Fall.
          await app.evaluate(() => {
            location.hash = "#/";
          });
          await expect(app.locator(".media-mini-title")).toHaveText(new RegExp(TITLE.slice(0, 12)), { timeout: 10_000 });
          await app.waitForTimeout(300);
          pruefe(await stand(app), "Übersicht", treffer, w, h, zoom);
        });
      }
    }
  });
}
