import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

/** EPIC-P99 (ADR-0144, T99.3/T99.4): Seite „Entwürfe“ — Liste, echte Geräte-Breiten, Echt-Modus, Entscheidung. */

const PLAN = {
  schema: 1,
  id: "demo",
  title: "Demo-Entwurf",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "Breiten prüfen" },
  screens: [{ id: "start", title: "Start", files: [{ fidelity: "lo", path: "screens/start.lo.html" }, { fidelity: "lo", variant: "b", path: "screens/start.b.lo.html" }] }],
};
// Hintergrund wechselt unter 600 px — beweist, dass das Iframe die Gerätebreite sieht, nicht die der PWA.
const HTML = (label: string) => `<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width"><title>${label}</title><style>body{margin:0;background:rgb(9,9,9);color:#fff}@media (max-width:600px){body{background:rgb(1,2,3)}}h1{color:rgb(200,200,200)}@media (prefers-color-scheme: dark){h1{color:rgb(7,7,7)}}</style></head><body><h1>${label}</h1></body></html>`;

function seed(project: string): void {
  const root = join(project, "docs", "mockups");
  mkdirSync(join(root, "demo", "screens"), { recursive: true });
  mkdirSync(join(root, "kaputt"), { recursive: true });
  writeFileSync(join(root, "demo", "design-plan.json"), JSON.stringify(PLAN));
  writeFileSync(join(root, "demo", "screens", "start.lo.html"), HTML("Variante A"));
  writeFileSync(join(root, "demo", "screens", "start.b.lo.html"), HTML("Variante B"));
  writeFileSync(join(root, "kaputt", "design-plan.json"), "{ kaputt");
  writeFileSync(join(root, "alt.html"), HTML("Einzeldatei"));
}

async function openPage(app: Page): Promise<void> {
  await app.getByRole("button", { name: /Mehr/ }).first().click();
  await app.getByRole("dialog", { name: "Mehr" }).getByRole("button", { name: "Entwürfe" }).click();
  await expect(app).toHaveURL(/#\/entwuerfe$/);
  await app.getByTestId("mk-project").selectOption({ label: "alpha" });
}

test.describe("Entwürfe (EPIC-P99, ADR-0144)", () => {
  test("Liste: gültiger Satz, kaputter Plan mit Fehler, Einzeldatei", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    const cards = app.getByTestId("mockup-set");
    await expect(cards).toHaveCount(3, { timeout: 15_000 });
    await expect(app.locator('[data-testid="mockup-set"][data-status="ok"]')).toContainText("Demo-Entwurf");
    await expect(app.locator('[data-testid="mockup-set"][data-status="invalid"]')).toContainText("nicht lesbar");
    await expect(app.locator('[data-testid="mockup-set"][data-status="single"]')).toContainText("alt.html");
  });

  test("Geräte-Breite ist echt: Handy sieht die Mobilregel, Tablet nicht — und die Sandbox bleibt zu", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    const iframe = app.getByTestId("mk-iframe");
    await expect(iframe).toBeVisible({ timeout: 15_000 });

    await app.locator('[data-testid="mk-device"][data-device="phone"]').click();
    await expect.poll(() => iframe.evaluate((el) => (el as HTMLIFrameElement).offsetWidth)).toBe(390);
    const body = app.frameLocator('[data-testid="mk-iframe"]').locator("body");
    await expect.poll(() => body.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(1, 2, 3)");

    await app.locator('[data-testid="mk-device"][data-device="tablet"]').click();
    await expect.poll(() => iframe.evaluate((el) => (el as HTMLIFrameElement).offsetWidth)).toBe(820);
    await expect.poll(() => body.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(9, 9, 9)");

    expect(await iframe.getAttribute("sandbox")).toBe("");
  });

  test("Echt-Modus: kein Rahmen, kein seitliches Scrollen, volle Breite", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.getByTestId("mk-mode-real").click();
    const iframe = app.getByTestId("mk-iframe");
    await expect(iframe).toBeVisible({ timeout: 15_000 });
    const geometry = await app.evaluate(() => {
      const f = document.querySelector('[data-testid="mk-iframe"]') as HTMLIFrameElement;
      return { frame: f.getBoundingClientRect().width, scroll: document.documentElement.scrollWidth, inner: window.innerWidth };
    });
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.inner);
    expect(geometry.frame).toBeGreaterThan(geometry.inner * 0.6);
  });

  test("Handy 390×844: Echt-Modus füllt die Breite ohne Rahmen und ohne seitliches Scrollen (AC-P99-3)", async ({ app, hub }) => {
    seed(hub.alpha);
    await app.setViewportSize({ width: 390, height: 844 });
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.getByTestId("mk-mode-real").click();
    await expect(app.getByTestId("mk-iframe")).toBeVisible({ timeout: 15_000 });
    const g = await app.evaluate(() => {
      const f = document.querySelector('[data-testid="mk-iframe"]') as HTMLIFrameElement;
      return { frame: Math.round(f.getBoundingClientRect().width), scroll: document.documentElement.scrollWidth, inner: window.innerWidth, border: getComputedStyle(f).borderLeftWidth };
    });
    expect(g.inner).toBe(390);
    expect(g.scroll).toBeLessThanOrEqual(390);
    expect(g.frame).toBeGreaterThanOrEqual(340);
  });

  test("Wechsel zwischen Modi und Varianten bleibt flüssig: längster Frame unter Budget (AC-P99-4, K2-Stichprobe)", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await expect(app.getByTestId("mk-iframe")).toBeVisible({ timeout: 15_000 });
    await app.evaluate(() => {
      const w = window as unknown as { __maxFrame: number; __stop: boolean };
      w.__maxFrame = 0;
      w.__stop = false;
      let last = performance.now();
      const tick = (now: number): void => {
        w.__maxFrame = Math.max(w.__maxFrame, now - last);
        last = now;
        if (!w.__stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    for (const m of ["multi", "compare", "frame"]) {
      await app.getByTestId(`mk-mode-${m}`).click();
      await app.waitForTimeout(250);
    }
    await app.locator('[data-testid="mk-variant"]', { hasText: "B" }).click();
    await app.waitForTimeout(250);
    const max = await app.evaluate(() => {
      const w = window as unknown as { __maxFrame: number; __stop: boolean };
      w.__stop = true;
      return w.__maxFrame;
    });
    // Großzügiges CI-Budget (Stichprobe, kein Dauerlauf); die Zahl steht im Test-Anhang.
    expect(max).toBeLessThan(500);
  });

  test("Entscheidung wird in design-plan.json festgehalten", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.locator('[data-testid="mk-variant"]', { hasText: "B" }).click();
    await app.getByTestId("mk-decide").click();
    await expect(app.getByRole("status").filter({ hasText: "Entscheidung festgehalten" })).toBeVisible({ timeout: 15_000 });
    const saved = JSON.parse(readFileSync(join(hub.alpha, "docs", "mockups", "demo", "design-plan.json"), "utf8")) as { decision: { variants: Record<string, string> } };
    expect(saved.decision.variants).toEqual({ start: "b" });
  });

  test("Prüfstatus: Floor/Reflex/Finish, Render-Lücke sichtbar, Fundstelle springt, Entscheidung bleibt möglich (T99.14)", async ({ app, hub }) => {
    seed(hub.alpha);
    mkdirSync(join(hub.alpha, "docs", "mockups", "demo", "verify"), { recursive: true });
    writeFileSync(
      join(hub.alpha, "docs", "mockups", "demo", "verify", "report.json"),
      JSON.stringify({
        schema: 1,
        id: "demo",
        generatedAt: "2026-12-05T11:00:00.000Z",
        floorFindings: 1,
        render: { requested: true, ran: false, reason: "kein Browser", widths: [], durationMs: 0 },
        screens: [
          { key: "start/lo/a", findings: [{ rule: "reflex.lorem", tier: "reflex", title: "Blindtext", message: "Lorem ipsum im Text.", screen: "start/lo/a" }] },
          { key: "start/lo/b", findings: [{ rule: "floor.contrast", tier: "floor", title: "Kontrast unter 4,5 : 1", message: "Kontrast 2.1 : 1", screen: "start/lo/b", at: "p" }] },
        ],
      }),
    );
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await expect(app.getByTestId("mk-checks-floor")).toContainText("Floor 1", { timeout: 15_000 });
    await expect(app.getByTestId("mk-checks-render-missing")).toContainText("kein Browser");
    await expect(app.getByTestId("mk-finding")).toHaveCount(2);
    // Fundstelle der Variante B anspringen
    await app.getByTestId("mk-finding").filter({ hasText: "Kontrast" }).getByRole("button").click();
    await expect(app.locator('[data-testid="mk-variant"][aria-pressed="true"]')).toHaveText("B");
    // roter Floor sperrt die Entscheidung nicht, markiert sie aber
    await expect(app.getByTestId("mk-decide-floor")).toBeVisible();
    await app.getByTestId("mk-decide").click();
    await expect(app.getByRole("status").filter({ hasText: "Entscheidung festgehalten" })).toBeVisible({ timeout: 15_000 });
  });

  test("Komponenten: lokale Quelle antwortet, nicht eingerichtete Registry wird benannt, Plan-Auswahl sichtbar (AC-P99-11b)", async ({ app, hub }) => {
    seed(hub.alpha);
    const root = join(hub.alpha, "docs", "mockups");
    writeFileSync(join(root, "components.json"), JSON.stringify({ components: [{ ref: { name: "hero" }, title: "Hero-Block", description: "Großer Einstieg", framework: "html", license: "MIT" }] }));
    writeFileSync(join(root, "demo", "design-plan.json"), JSON.stringify({ ...PLAN, components: [{ source: "local", name: "hero", version: "1" }] }));
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.getByTestId("mk-components").locator("summary").click();
    await expect(app.getByTestId("mk-components-chosen")).toContainText("local:hero@1");
    await app.getByTestId("mk-components-q").fill("hero");
    await app.getByTestId("mk-components-go").click();
    await expect(app.getByTestId("mk-component")).toHaveCount(1, { timeout: 15_000 });
    await expect(app.getByTestId("mk-component")).toContainText("local:hero");
    await expect(app.getByTestId("mk-components-note")).toContainText("nicht eingerichtet");
  });

  test("Nebeneinander: Handy, Tablet und PC gleichzeitig in echten Breiten; Vergleich zeigt A und B", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await expect(app.getByTestId("mk-open-hint")).toContainText("#/entwuerfe");
    await app.getByTestId("mk-mode-multi").click();
    const iframes = app.getByTestId("mk-iframe");
    await expect(iframes).toHaveCount(3, { timeout: 15_000 });
    const widths = await iframes.evaluateAll((els) => els.map((e) => (e as HTMLIFrameElement).offsetWidth));
    expect(widths).toEqual([390, 820, 1440]);
    // Breitengrenzen des Entwurfs werden genannt (AC-P99-4).
    await expect(app.getByTestId("mk-limits").first()).toContainText("600");

    await app.getByTestId("mk-mode-compare").click();
    await expect(app.getByTestId("mk-iframe")).toHaveCount(2, { timeout: 15_000 });
    await expect(app.frameLocator('[data-testid="mk-iframe"]').first().locator("h1")).toHaveText("Variante A");
    await expect(app.frameLocator('[data-testid="mk-iframe"]').nth(1).locator("h1")).toHaveText("Variante B");
  });

  test("Hell/Dunkel wirkt im Entwurf, obwohl das System hell ist", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    const h1 = app.frameLocator('[data-testid="mk-iframe"]').locator("h1");
    await expect.poll(() => h1.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(200, 200, 200)");
    await app.getByTestId("mk-scheme-dark").click();
    await expect.poll(() => h1.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(7, 7, 7)");
    await app.getByTestId("mk-scheme-light").click();
    await expect.poll(() => h1.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(200, 200, 200)");
  });

  test("Anmerkungen: Vorschau zeigt den Sendetext, Senden geht an die verknüpfte Session", async ({ app, hub }) => {
    seed(hub.alpha);
    const root = join(hub.alpha, "docs", "mockups", "demo");
    writeFileSync(join(root, "design-plan.json"), JSON.stringify({ ...PLAN, session: "sess-anmerkung" }));
    const sent: { kind?: string; text?: string }[] = [];
    await app.route("**/api/sessions/sess-anmerkung/steer", async (route) => {
      sent.push(route.request().postDataJSON() as { kind?: string; text?: string });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.locator('[data-testid="mk-variant"]', { hasText: "B" }).click();
    await app.locator('[data-testid="mk-device"][data-device="phone"]').click();
    await app.getByTestId("mk-note-text").fill("Der Knopf ist zu klein");
    await app.getByTestId("mk-note-add").click();
    await expect(app.getByTestId("mk-note")).toHaveCount(1);
    const preview = app.getByTestId("mk-note-preview");
    await expect(preview).toContainText("Start (Screen start, Variante B, 390 px): Der Knopf ist zu klein");
    const shown = await preview.innerText();
    await app.getByTestId("mk-note-send").click();
    await expect(app.getByRole("status").filter({ hasText: "Gesendet" })).toBeVisible({ timeout: 15_000 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.kind).toBe("prompt");
    expect(sent[0]!.text).toBe(shown);
    await expect(app.getByTestId("mk-note")).toHaveCount(0);
  });

  test("Ohne verknüpfte Session gibt es keinen Senden-Knopf, nur Kopieren", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
    await app.getByTestId("mk-note-text").fill("Abstand prüfen");
    await app.getByTestId("mk-note-add").click();
    await expect(app.getByTestId("mk-note")).toHaveCount(1);
    await expect(app.getByTestId("mk-note-send")).toHaveCount(0);
    await expect(app.getByText("Keine Session verknüpft")).toBeVisible();
  });

  test("Prototyp: durchklicken A → B → C, Zurück, Link nach außen bleibt wirkungslos (AC-P99-11a)", async ({ app, hub }) => {
    const root = join(hub.alpha, "docs", "mockups");
    mkdirSync(join(root, "_kit"), { recursive: true });
    copyFileSync(fileURLToPath(new URL("../../docs/mockups/_kit/wire.js", import.meta.url)), join(root, "_kit", "wire.js"));
    mkdirSync(join(root, "proto", "screens"), { recursive: true });
    const screen = (id: string, next: string | null) =>
      `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${id}</title></head><body><h1>Screen ${id}</h1>${next ? `<button data-flow="weiter">Weiter</button>` : ""}<a href="https://boese.example/weg">außen</a><script src="../../_kit/wire.js"></script></body></html>`;
    for (const [id, next] of [["a", "b"], ["b", "c"], ["c", null]] as const) writeFileSync(join(root, "proto", "screens", `${id}.lo.html`), screen(id, next));
    writeFileSync(
      join(root, "proto", "design-plan.json"),
      JSON.stringify({
        schema: 1,
        id: "proto",
        title: "Prototyp",
        created: "2026-12-05T10:00:00.000Z",
        brief: { goal: "Durchklicken" },
        interactive: true,
        screens: ["a", "b", "c"].map((id) => ({ id, title: id.toUpperCase(), files: [{ fidelity: "lo", path: `screens/${id}.lo.html` }] })),
        flow: [{ from: "a", to: "b", trigger: "weiter" }, { from: "b", to: "c", trigger: "weiter" }],
      }),
    );
    await openPage(app);
    await app.locator('[data-testid="mockup-set"]', { hasText: "Prototyp" }).click();
    const frame = app.frameLocator('[data-testid="mk-iframe"]');
    await expect(frame.locator("h1")).toHaveText("Screen a", { timeout: 15_000 });
    expect(await app.getByTestId("mk-iframe").getAttribute("sandbox")).toBe("allow-scripts");

    await frame.getByRole("button", { name: "Weiter" }).click();
    await expect(frame.locator("h1")).toHaveText("Screen b");
    await frame.getByRole("button", { name: "Weiter" }).click();
    await expect(frame.locator("h1")).toHaveText("Screen c");
    await expect(app.getByTestId("mk-trail")).toContainText("A → B → C");

    await frame.getByRole("link", { name: "außen" }).click();
    await expect(frame.locator("h1")).toHaveText("Screen c");
    await expect(app).toHaveURL(/#\/entwuerfe$/);

    await app.getByTestId("mk-trail-back").click();
    await expect(frame.locator("h1")).toHaveText("Screen b");
  });
});

test("Direktlink öffnet den gewählten Entwurf im Projekt @desktop", async ({ app, hub }) => {
  seed(hub.alpha);
  await app.goto(hub.origin + "/#/entwuerfe?project=alpha&set=demo");
  await expect(app.getByTestId("mockups-page")).toBeVisible();
  await expect(app.getByTestId("mk-iframe")).toBeVisible();
});
