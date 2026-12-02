import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** EPIC-P99 (ADR-0143, T99.3/T99.4): Seite „Entwürfe“ — Liste, echte Geräte-Breiten, Echt-Modus, Entscheidung. */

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

test.describe("Entwürfe (EPIC-P99, ADR-0143)", () => {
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

  test("Nebeneinander: Handy, Tablet und PC gleichzeitig in echten Breiten; Vergleich zeigt A und B", async ({ app, hub }) => {
    seed(hub.alpha);
    await openPage(app);
    await app.locator('[data-testid="mockup-set"][data-status="ok"]').click();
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
});
