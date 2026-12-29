import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P95 T95.7 (AC-P95-3, -5, -6, -11): Kontingent und Strom auf der Provider-Seite.
 * Anonymisierte Fixture: ein Konto mit laufendem 5-h-Fenster, zwei lokale Engines (eine über Namen einem gemessenen
 * Rechner zugeordnet, eine hinter einer nackten IP) und ein 5-min-Stromverlauf mit Lücke.
 */
const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Date.now();
const iso = (offset: number) => new Date(NOW + offset).toISOString();
const features = { followUp: true, interrupt: true, toolGate: "native", questions: true, modelChoice: "start", skills: false, agents: false, images: false, files: false, contextFork: false };
const engineFeatures = { slots: false, metrics: true, props: false, halogen: false };
const engine = (id: string, label: string, url: string) => ({ id, kind: "llamacpp", label, url, status: { ok: true }, lastSampleAt: iso(-10_000), features: engineFeatures, kurz: { decodeTokS: null, prefillTokS: null } });
/** 5-min-Schritte rückwärts ab jetzt; im 5-h-Fenster nur die letzten zwei Stunden gemessen. */
const history = (range: string, count: number, watts: number) => ({
  key: "power:components", range, stepSec: 300, days: [],
  points: Array.from({ length: count }, (_, i) => [NOW - i * 5 * MIN, watts, watts, watts]),
});

async function fixture(app: Page): Promise<void> {
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  await app.route("**/api/adapters", (route) => route.fulfill(json([
    { id: "konto-a", harness: "claude", version: "1.0.0", capabilities: { reasoning: true, tools: true, cost: false, steer: true, usage: true, features }, enhance: false },
  ])));
  await app.route("**/api/adapters/*/usage", (route) => route.fulfill(json({
    adapterId: "konto-a", supported: true, observedAt: iso(-2 * MIN),
    quota: { windows: [{ id: "five_hour", utilization: 0.37, resetsAt: iso(2 * HOUR + 30 * MIN) }, { id: "seven_day", utilization: 0.85, resetsAt: iso(3 * 24 * HOUR) }] },
  })));
  await app.route("**/api/adapters/*/models", (route) => route.fulfill(json({ adapterId: "konto-a", models: [{ id: "m1" }], defaultModel: null, customIds: [] })));
  await app.route("**/api/inference/sources", (route) => route.fulfill(json({
    generatedAt: iso(0), fensterH: 1, schwelleGelesen: 0,
    quellen: [engine("gpu", "GPU-Rechner", "http://rechner2-gpu.example.internal:8100"), engine("ip", "Engine per IP", "http://192.0.2.10:8080")],
  })));
  await app.route("**/api/quota-accounts", (route) => route.fulfill(json({ accounts: [
    { id: "glm", label: "GLM Coding Plan", kind: "zai", observedAt: iso(-MIN), error: null, available: null, balances: [], windows: [{ id: "five_hour", utilization: 0.06, resetsAt: iso(3 * HOUR) }, { id: "tools_month", utilization: 0, resetsAt: iso(9 * 24 * HOUR) }] },
    { id: "deepseek", label: "DeepSeek", kind: "deepseek", observedAt: iso(-MIN), error: null, available: true, windows: [], balances: [{ currency: "USD", total: "10.00" }] },
  ] })));
  await app.route("**/api/hostmetrics", (route) => route.fulfill(json({
    generatedAt: iso(0),
    hosts: [
      { id: "hub", label: "hub", kind: "hub", status: { ok: true }, ts: iso(0), intervalSec: 10, summary: null, spark: [], today: null },
      { id: "rechner2", label: "rechner2", kind: "peer", status: { ok: true }, ts: iso(0), intervalSec: 10, summary: null, spark: [], today: null },
    ],
  })));
  await app.route("**/api/hostmetrics/history?*", (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("id") !== "rechner2") return route.fulfill(json({ error: "unbekannt" }, 404));
    return route.fulfill(json(url.searchParams.get("range") === "7d" ? history("7d", 2016, 60) : history("24h", 24, 120)));
  });
}

const card = (app: Page, id: string) => app.locator(`[data-testid="provider-card"][data-provider$="/${id}"]`);
/** Bilder nur, wenn `STATUS_SHOT` einen Ordner nennt — Sichtprüfung, nicht Teil der Prüfung. */
const shot = async (app: Page, name: string): Promise<void> => {
  if (process.env.STATUS_SHOT) await app.screenshot({ path: `${process.env.STATUS_SHOT}/${test.info().project.name}-${name}.png`, fullPage: true, animations: "disabled" });
};

test("AC-P95-3/-5/-11: Kontingent mit Rest und Neustart, Strom lokaler Engines mit Rechner und Lücke @desktop", async ({ app, hub }) => {
  await fixture(app);
  await app.goto(`${hub.origin}/#/status`);
  await app.reload();

  // Je Fenster: verbraucht, Balken, Rest und Neustart absolut mit Zone und relativ.
  const five = card(app, "konto-a").locator('[data-field="quota"]').filter({ hasText: "5 Stunden" });
  await expect(five).toContainText("37 % verbraucht");
  await expect(five.getByTestId("quota-rest")).toHaveText("63 % übrig");
  await expect(five.getByTestId("quota-reset")).toContainText(/neu ab .+, in 2 h (29|30) min/);
  await expect(five.getByTestId("quota-reset")).toContainText(/(MEZ|MESZ|UTC|GMT[+-]?\d*)/);
  const seven = card(app, "konto-a").locator('[data-field="quota"]').filter({ hasText: "7 Tage" });
  await expect(seven).toHaveAttribute("data-state", "warn");
  await expect(seven.getByTestId("quota-reset")).toContainText(/in (2 T 23 h|3 T 0 h)/);

  // Die zugeordnete Engine nennt den messenden Rechner; die 5 h sind nur zu 2 h gemessen.
  const power = card(app, "gpu").locator('[data-field="power"]');
  await expect(power).toHaveCount(2);
  await expect(power.first()).toContainText("Ø 120 W");
  await expect(power.first()).toContainText("auf rechner2");
  await expect(power.first()).toContainText("2 von 5 h gemessen");
  await expect(power.nth(1)).toContainText("Ø 60 W");

  // Hinter einer nackten IP borgt die Engine keinen Wert vom Hub.
  await expect(card(app, "ip").locator('[data-field="power"]')).toHaveText(/Keinem gemessenen Rechner zugeordnet/);
  await expect(card(app, "ip")).not.toContainText(" W,");
  // Anbieterkonten: Coding-Plan mit Fenstern, PAYG mit Guthaben (AC-P95-4).
  await expect(card(app, "glm").locator('[data-field="quota"]').filter({ hasText: "5 Stunden" })).toContainText("6 % verbraucht");
  await expect(card(app, "glm")).toContainText("Werkzeugaufrufe im Monat: 0 % verbraucht");
  await expect(card(app, "deepseek")).toContainText("Guthaben 10.00 USD");
  await shot(app, "provider");
});

test("AC-P95-6: Kontingent und Strom bleiben auf dem Handy lesbar, ohne Querscrollen", async ({ app, hub }) => {
  await fixture(app);
  await app.goto(`${hub.origin}/#/status`);
  await app.reload();
  await expect(card(app, "konto-a").getByTestId("quota-meter")).toHaveCount(2);
  await expect(card(app, "gpu").locator('[data-field="power"]').first()).toContainText("auf rechner2");
  expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await shot(app, "provider");
});
