import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { TestHub, type HubOptions } from "./hub.ts";
import { openPhoneTab, phone } from "./phone.ts";

export { expect };

/**
 * BUG-0163: Streng getaktete Specs (~Sekunden-Fenster) laufen auf GitHub-
 * gehosteten Runnern (2 vCPU, ~5× langsamer als lokal) nicht aussagekräftig.
 * `AV_HOSTED_RUNNER=1` setzt die ci.yml; betroffene Tests skippen dort
 * sichtbar via `test.skipIf(hostedRunner)` und bleiben lokal Pflicht.
 */
export const hostedRunner = process.env.AV_HOSTED_RUNNER === "1";
/** EPIC-P115: im E2E-Bau zum Einbetten freigegebene Test-Origins (global-setup.ts); `https://draw.example.evil` ist es nicht.
 * T115.7: dazu eine Adresse auf diesem Rechner mit Klartext. Auch sie liefert `support/apps.ts` über `context.route` aus —
 * ein Dienst auf diesem Port wird nie erreicht, ob einer läuft oder nicht. */
export const E2E_EMBED_ORIGIN = "https://draw.example";
export const E2E_LOCAL_ORIGIN = "http://127.0.0.1:5020";

interface Fixtures {
  hubOptions: HubOptions;
  hub: TestHub;
  /** A page that already holds the device token and shows the overview. */
  app: Page;
}

export const test = base.extend<Fixtures>({
  hubOptions: [{}, { option: true }],

  hub: async ({ hubOptions }, use, testInfo) => {
    const hub = await TestHub.start(hubOptions);
    try {
      await use(hub);
    } finally {
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach("hub.log", { body: readFileSync(hub.logPath), contentType: "text/plain" }).catch(() => undefined);
      }
      await hub.stop();
    }
  },

  // Every test fails on an uncaught exception in the PWA — a crash that
  // happens to leave the asserted text on screen is still a crash.
  page: async ({ page, hub }, use) => {
    // Mit ANCIENTVOID_E2E_CDP (scripts/phone-e2e.mjs) ist der Browser das echte Handy statt des Playwright-Browsers.
    const tab = phone.active ? await openPhoneTab(hub.port) : null;
    const target = tab ? tab.page : page;
    const errors: string[] = [];
    target.on("pageerror", (err) => errors.push(err.message));
    try {
      await use(target);
      expect(errors, "uncaught PWA exceptions").toEqual([]);
    } finally {
      await tab?.close();
    }
  },

  app: async ({ page, hub }, use) => {
    await signIn(page, hub);
    await page.goto(hub.origin);
    await expect(page.getByRole("heading", { name: "AncientVoid", exact: true })).toBeVisible();
    await use(page);
  },
});

/**
 * EPIC-P94 / P86: Produkt-Default der Tiefenebene wiederherstellen.
 * Der Harness lässt 3D sonst aus (`signIn`); Specs, die Flug/Blur prüfen,
 * rufen dies vor dem Reload.
 */
export async function enableProductDepth3d(page: Page): Promise<void> {
  await page.evaluate(() => {
    localStorage.setItem("ancientvoid.e2e.depth3d", "product");
    localStorage.removeItem("ancientvoid.depth3d");
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute("data-ctx-3d"))).toBe("on");
}

export async function signIn(page: Page, hub: TestHub): Promise<void> {
  // Always replace. On the phone, Chrome keeps localStorage per 127.0.0.1 port.
  // A recycled port still holds the previous hub's token, and the gate then
  // stays up with that token filled (BUG-0054).
  // Top frame only: this init script runs in EVERY frame — a sandboxed
  // preview iframe (EPIC-P29, opaque origin) would throw on localStorage
  // and surface as an uncaught page error that belongs to nobody.
  await page.addInitScript((token) => {
    if (window.top === window) {
      localStorage.setItem("ancientvoid.token", token);
      // EPIC-P61 (Premortem 2): Sprach-Standard Deutsch — die bestehenden Specs
      // suchen deutsche Strings; der Runner-Host darf nicht die Sprache wählen.
      // Set-default: Das Sprach-Spec schreibt den Wert selbst und behält ihn
      // über Reloads (addInitScript läuft vor jeder Navigation).
      if (!localStorage.getItem("ancientvoid.language")) localStorage.setItem("ancientvoid.language", "de");
      // EPIC-P128 T128.23: Ab Werk sind Kachelleiste und Kopf der Übersicht eingeklappt. Die übrigen Specs bedienen die
      // Knöpfe darin direkt; das Einklappen selbst prüft uebersicht-einklappen.spec.ts ohne diese Vorgabe.
      if (localStorage.getItem("ancientvoid.e2e.fold") !== "product") {
        for (const [key, value] of [["ancientvoid.tileBarFolded", "0"], ["ancientvoid.overview.headOpen", "1"]] as const)
          if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      }
      // P0079: Ab Werk zeigt die Übersicht eine Liste nach letzter Änderung; die bestehenden Specs prüfen die Gruppen
      // nach Stand. Set-default: ein Spec, das die Liste prüft, schreibt den Wert vorher selbst.
      if (localStorage.getItem("ancientvoid.overview.sort") === null) localStorage.setItem("ancientvoid.overview.sort", "stand");
      // EPIC-P94 T94.1 / P86: Produkt-Default ist 3D an. Für Layout-, Klick- und
      // Geometrie-Specs bleibt die Tiefe aus — sonst sind Ziele „not stable“ und
      // Transform-Messungen (transform: none) greifen daneben. Specs, die die
      // Tiefe prüfen, setzen `ancientvoid.e2e.depth3d` auf „product“ und lassen
      // den Produkt-Default (Key fehlt = an) bzw. den UI-Schalter wirken.
      if (localStorage.getItem("ancientvoid.e2e.depth3d") !== "product") {
        localStorage.setItem("ancientvoid.depth3d", "0");
      }
    }
  }, hub.token);
}

/** Opens a session through the overview, the way a user does. */
export async function openFromOverview(page: Page, adapter: string): Promise<void> {
  await page.locator(".dock").getByRole("button", { name: "Start", exact: true }).click();
  await page.locator(".session-card").filter({ hasText: adapter }).first().locator(".session-open").click();
}

export function statusPill(page: Page) {
  return page.locator(".head");
}

/**
 * EPIC-P43 T43.3: ein Ziel der globalen Navigation öffnen. Am PC steht jedes Ziel in der Leiste,
 * am Handy und Tablet liegen Sessions, Agenten, Wissen, System und Konto unter „Mehr“; Start,
 * Dateibaum und Terminal stehen dort direkt im Dock (Nutzerentscheid 21.12.2026).
 */
export async function dockGo(page: Page, name: string): Promise<void> {
  const dock = page.locator(".dock");
  const label = name === "Dateibaum" && await page.getByRole("navigation", { name: "Sidebar", exact: true }).count() ? "Projektansicht" : name;
  const target = dock.getByRole("button", { name: label, exact: true });
  const more = dock.getByRole("button", { name: "Mehr", exact: true });
  // Nach einem Reload steht das Dock nicht sofort — erst dann ist „nicht sichtbar“ eine Aussage.
  await expect(dock.getByRole("button").first()).toBeVisible();
  if (await target.isVisible()) return target.click();
  if (await openHiddenPage(page, name)) return;
  await more.click();
  await page.getByRole("dialog", { name: "Mehr" }).getByRole("button", { name, exact: true }).click();
}

/** EPIC-P128 T128.2: ab Werk nicht in der Leiste am PC — dort führt der Direktlink hin; die Schnellsuche prüft seitenmenue.spec.ts. */
const HIDDEN_PAGES: Record<string, string> = { Swarms: "swarms", Fabric: "fabric", Medien: "medien", Analyse: "analyse", Statistik: "statistik", "Release-Notes": "releasenotes", Pentest: "pentest", "Am PC eintippen": "pc", Netz: "netz" };
export async function openHiddenPage(page: Page, name: string): Promise<boolean> {
  const slug = HIDDEN_PAGES[name];
  if (!slug || !(await page.getByRole("navigation", { name: "Sidebar", exact: true }).isVisible())) return false;
  await page.evaluate((hash) => void (location.hash = hash), `#/${slug}`);
  return true;
}

/** Enable the workspace mode that adds a tile when a new target opens. */
export async function enableAutoTiling(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Layout lösen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Layout fixieren", exact: true })).toBeVisible();
}

/**
 * EPIC-P43 T43.3: die Freigabe-Warteschlange von Start aus öffnen — über „n Freigaben · alle zeigen“
 * bei „Du bist dran“, oder über das Banner, wenn die Freigabe an keiner Karte hängt.
 */
export async function openApprovals(page: Page): Promise<void> {
  await page.locator(".approval-link, .approval-banner").first().click();
}

/**
 * T8.6: dieses Gerät hat alles Vorhandene gesehen (Lesezeiger auf dem jetzigen
 * Stand) — fertige Sessions stehen danach unter „Ruhig“ statt unter „Du bist dran“.
 */
export async function seeAll(page: Page, hub: TestHub): Promise<void> {
  await hub.until(async () => (await hub.sessions()).every((s) => s.status !== "starting" && s.status !== "working"), "Sessions ruhig");
  const { body } = await hub.api<{ sessions: { id: string; hostId?: string; lastSeq: number }[] }>("/api/fleet");
  const seen = Object.fromEntries(body.sessions.map((s) => [`${s.hostId ?? ""}:${s.id}`, s.lastSeq]));
  await page.evaluate((map) => localStorage.setItem("ancientvoid.seen", JSON.stringify(map)), seen);
  await page.reload();
}

/** EPIC-P43 T43.3: „Ruhig“ ist zu, solange oben etwas steht — für Tests, die eine ruhige Session brauchen. */
export async function openQuiet(page: Page): Promise<void> {
  const fold = page.locator(".section-zuletzt .section-fold");
  await fold.waitFor();
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
}

/** ADR-0185: Alles neben Titel, Zustand und Ansichten steht im aufgeklappten Kopf. Gibt dessen Inhalt zurück. */
export async function openHead(scope: Page | Locator): Promise<Locator> {
  const title = scope.locator(".head-title").first();
  const panel = scope.locator(".head-panel-in").first();
  await title.waitFor();
  // Ein Tipp kann genau in den Aufbau der Ansicht fallen; dann noch einmal, wie es ein Mensch täte.
  await expect(async () => {
    if ((await title.getAttribute("aria-expanded")) !== "true") await title.click();
    await expect(panel).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 12_000 });
  return panel;
}

export async function closeHead(scope: Page | Locator): Promise<void> {
  const title = scope.locator(".head-title").first();
  if ((await title.getAttribute("aria-expanded")) === "true") await title.click();
  await expect(scope.locator(".head-panel-in").first()).toHaveCount(0);
}

/** Eine Aktion aus dem aufgeklappten Kopf (früher das Menü „⋮“). */
export async function headAction(scope: Page | Locator, name: string | RegExp): Promise<void> {
  const panel = await openHead(scope);
  await panel.getByRole("button", typeof name === "string" ? { name, exact: true } : { name }).click();
}

/** Was im aufgeklappten Kopf unter „Auf einen Blick“ steht: Harness, Modell, Projekt, Rechner, Kontext, Tokens. */
export async function expectHeadFacts(scope: Page | Locator, ...texts: (string | RegExp)[]): Promise<void> {
  const facts = (await openHead(scope)).locator(".head-facts");
  for (const text of texts) await expect(facts).toContainText(text);
  await closeHead(scope);
}

/** Die Ansichten im Kopf; auf schmalen Flächen liegen sie hinter einem Knopf, der dann geöffnet ist. */
export async function viewBar(scope: Page | Locator): Promise<Locator> {
  const bar = scope.locator(".head-views").first();
  await bar.waitFor();
  const fold = bar.locator(".head-views-now");
  if ((await fold.isVisible()) && (await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
  return bar;
}

/**
 * EPIC-P43 T43.4: eine Ansicht der Session öffnen. Chat, Änderungen (früher „Diff“), Git, Suche und Befehle
 * (früher „Code“/„Dateien“) sind Reiter — seit EPIC-P119 T119.1 immer, auch „Änderungen“ ohne Diff; der
 * Verlauf ist die Stufe „Alles“ des Chats („Chat“ = „Überblick“, „Details“ dazwischen; ChatLevelSwitch.tsx). Bericht, Graph, GitLab, Geräte und Umgebung liegen unter „Mehr“.
 */
export async function sessionTab(scope: Page | Locator, name: string): Promise<void> {
  const main = ({ Diff: "Änderungen", Code: "Befehle", Dateien: "Befehle" } as Record<string, string>)[name] ?? name;
  const level = ({ Chat: "overview", Details: "details", Verlauf: "all" } as Record<string, string>)[main];
  const direct = level ? "Chat" : ["Befehle", "Änderungen", "Git", "Suche"].includes(main) ? main : null;
  // Ein Tipp kann genau in den Aufbau der Ansicht fallen; dann noch einmal, wie es ein Mensch täte.
  await expect(async () => {
    const bar = await viewBar(scope);
    // Wortgrenze statt Präfix: „Git“ darf nicht „GitLab“ treffen; „Änderungen“ trägt die Zahl der Dateien.
    if (direct) return bar.getByRole("button", { name: new RegExp(`^${direct}(?:\\s|\\d|$)`) }).click({ timeout: 2_000 });
    const menu = bar.getByRole("menu", { name: "Weitere Ansichten" });
    if (!(await menu.isVisible())) await bar.locator(".subtabs-more-wrap > button").click({ timeout: 2_000 });
    await menu.getByRole("menuitem", { name: main, exact: true }).click({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  if (!level) return;
  const choice = scope.getByTestId(`chat-level-${level}`).first();
  await choice.focus();
  if ((await choice.getAttribute("aria-checked")) !== "true") await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", "true");
}

/**
 * EPIC-P43 (Kleinkram-Regel 6): Dateibaum, Browser und Geräte haben keine Randlaschen mehr. In einer Session
 * öffnet der Reiter „Befehle“ den Dateibaum, die Adresse `…/browser` den Browser und „Mehr“ die Geräte; ohne
 * Session der Dock-Knopf „Dateibaum“ (PC: „Projektansicht“).
 */
export async function openLayer(page: Page, name: "Dateibaum" | "Browser" | "Geräte"): Promise<void> {
  const bar = page.locator(".head-views").first();
  // Browser und Geräte gehören immer zu einer Session; der Dateibaum geht auch ohne (Dock „Dateibaum“).
  const inSession = await bar
    .waitFor({ timeout: name === "Dateibaum" ? 3_000 : 15_000 })
    .then(() => true)
    .catch(() => false);
  if (!inSession) return dockGo(page, name);
  if (name === "Dateibaum") {
    await sessionTab(page, "Befehle");
    await page.getByRole("button", { name: "Dateibaum öffnen" }).first().click();
    return;
  }
  if (name === "Browser") {
    await page.evaluate(() => {
      const hash = location.hash;
      const hosted = /^#\/hosts\/([^/?#]+)\/sessions\/([^/?#]+)/.exec(hash);
      const local = /^#\/sessions\/([^/?#]+)/.exec(hash);
      if (hosted) location.hash = `#/hosts/${hosted[1]}/sessions/${hosted[2]}/browser`;
      else if (local) location.hash = `#/sessions/${local[1]}/browser`;
      else throw new Error("keine Session für den Browser");
    });
    await expect(page.getByTestId("browser-panel")).toBeVisible();
    return;
  }
  await (await viewBar(page)).locator(".subtabs-more-wrap > button").click();
  await bar.getByRole("menu", { name: "Weitere Ansichten" }).getByRole("menuitem", { name, exact: true }).click();
}

/**
 * EPIC-P43 T43.5 (Kleinkram-Regel 3): eine Aktion der Session-Karte. Mit Maus steht sie beim Überfahren
 * da, auf Touch erst nach langem Drücken — der Weg über das Menü „⋯“ der Karte geht überall.
 */
export async function cardAction(card: Locator, name: string): Promise<void> {
  const inline = card.locator(".session-card-actions").getByRole("button", { name, exact: true });
  if (await inline.isVisible()) {
    await card.hover();
    return inline.click();
  }
  await card.locator(".row-menu-btn").click();
  await card.getByRole("menu").getByRole("menuitem", { name, exact: true }).click();
}

/**
 * Klick auf eine Taste, die ihr eigenes Fenster schließt („In die App zurück“). Unter Last schließt das
 * Fenster, bevor Playwright den Klick quittiert („Target closed“) — das zählt nur, wenn es wirklich zu ist.
 */
export async function clickClosing(page: Page, target: Locator): Promise<void> {
  const closed = page.waitForEvent("close");
  await target.click().catch((err: unknown) => {
    if (!page.isClosed()) throw err;
  });
  await closed;
}

/** Pausieren und Beenden stehen im aufgeklappten Kopf. */
export async function sessionControl(page: Page, name: "Pause" | "Stop"): Promise<void> {
  await headAction(page, name);
}
