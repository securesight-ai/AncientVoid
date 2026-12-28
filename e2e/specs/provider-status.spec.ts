import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P128 T128.7 / AC-P128-5: Fällt eine Quelle aus, bleiben alle konfigurierten Anbieter sichtbar,
 * und ein fehlender Wert erscheint nie als Null. Anonymisierte Fixture: zwei Konten desselben Programms,
 * eine gemessene Null, eine fehlende und eine alte Messung, ein Anbieter ohne Kontingent-Signal.
 */
const HOUR = 3_600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
const features = { followUp: true, interrupt: true, toolGate: "native", questions: true, modelChoice: "start", skills: false, agents: false, images: false, files: false, contextFork: false };
const adapter = (id: string, harness: string, usage = true) => ({ id, harness, version: "1.0.0", capabilities: { reasoning: true, tools: true, cost: false, steer: true, usage, features }, enhance: false });
const usage = (adapterId: string, over: Record<string, unknown>) => ({ adapterId, supported: true, quota: null, observedAt: null, ...over });

const USAGE: Record<string, unknown> = {
  "konto-a": usage("konto-a", { quota: { windows: [{ id: "five_hour", utilization: 0, resetsAt: iso(3 * HOUR) }] }, observedAt: iso(-60_000) }),
  "konto-b": usage("konto-b", { quota: { windows: [{ id: "five_hour", utilization: 0.42, resetsAt: iso(-2 * HOUR) }] }, observedAt: iso(-7 * HOUR) }),
  "ohne-messung": usage("ohne-messung", {}),
  "ohne-signal": usage("ohne-signal", { supported: false }),
};

async function fixture(app: Page): Promise<void> {
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  await app.route("**/api/adapters", (route) => route.fulfill(json([
    adapter("konto-a", "claude"), adapter("konto-b", "claude"), adapter("ohne-messung", "opencode"), adapter("ohne-signal", "pi", false), adapter("ausgefallen", "codex"),
  ])));
  await app.route("**/api/adapters/*/usage", (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/")[3]!);
    return route.fulfill(USAGE[id] ? json(USAGE[id]) : json({ error: "Quelle ausgefallen" }, 503));
  });
  await app.route("**/api/adapters/*/models", (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/")[3]!);
    if (id === "ohne-messung") return route.fulfill(json({ adapterId: id, models: null, defaultModel: null, customIds: [], catalogError: "Anmeldung beim Provider fehlgeschlagen", catalogErrorCategory: "auth" }));
    return route.fulfill(json({ adapterId: id, models: id === "ohne-signal" ? null : [{ id: "m1" }, { id: "m2" }], defaultModel: null, customIds: [] }));
  });
  await app.route("**/api/inventory", (route) => route.fulfill(json({ error: "Sonde ausgefallen" }, 503)));
}

const card = (app: Page, id: string) => app.locator(`[data-testid="provider-card"][data-provider$="/${id}"]`);
const fact = (app: Page, id: string, field: string) => card(app, id).locator(`[data-field="${field}"]`);

test("AC-P128-5: Fällt eine Quelle aus, bleiben alle Anbieter sichtbar und fehlende Werte sind nie null @desktop", async ({ app, hub }) => {
  await fixture(app);
  await app.goto(`${hub.origin}/#/status`);
  await app.reload();
  await expect(app.getByTestId("provider-card")).toHaveCount(5);

  // Zwei Konten desselben Programms bleiben zwei Einträge mit eigener Messung.
  await expect(card(app, "konto-a")).toContainText("Programm auf dem Hub");
  await expect(fact(app, "konto-a", "quota")).toContainText("0 % verbraucht");
  await expect(fact(app, "konto-a", "quota")).toHaveAttribute("data-state", "ok");
  await expect(fact(app, "konto-b", "quota")).toContainText("Fenster abgelaufen, aktueller Verbrauch unbekannt (zuletzt 42 %)");
  await expect(fact(app, "konto-b", "quota")).toHaveAttribute("data-state", "stale");
  await expect(fact(app, "ohne-messung", "quota")).toContainText("Noch keine Kontingentmeldung");
  await expect(fact(app, "ohne-signal", "quota")).toContainText("Meldet kein Kontingent");
  await expect(fact(app, "ausgefallen", "quota")).toContainText("Quelle antwortet nicht");
  for (const id of ["konto-b", "ohne-messung", "ohne-signal", "ausgefallen"]) await expect(fact(app, id, "quota")).not.toContainText("0 %");

  await expect(fact(app, "konto-a", "models")).toContainText("Ungeprüft");
  await card(app, "ohne-messung").getByRole("button", { name: "Modelle prüfen" }).click();
  await expect(card(app, "ohne-messung").getByTestId("provider-verdict")).toHaveText("Zugang prüfen");
  await expect(fact(app, "konto-a", "models")).toContainText("Ungeprüft");
  await app.getByRole("button", { name: "Neu prüfen", exact: true }).click();

  // Die Sonde ist aus: niemand gilt als bereit, die Seite nennt die fehlende Quelle.
  await expect(app.getByTestId("provider-failed")).toContainText("Versionsabfrage auf dem Hub");
  await expect(fact(app, "konto-a", "reach")).toHaveAttribute("data-state", "unknown");

  // Eine abgelehnte Anmeldung steht oben.
  await expect(app.getByTestId("provider-card").first()).toHaveAttribute("data-verdict", "auth");
  await expect(card(app, "ohne-messung").getByTestId("provider-verdict")).toHaveText("Zugang prüfen");

  // Prüftabelle: Quelle, Einheit, Zeitraum und Gültigkeit je Angabe.
  await card(app, "konto-a").getByText("Herkunft der Angaben").click();
  const row = card(app, "konto-a").getByTestId("provider-origin").getByRole("row").filter({ hasText: "Kontingent" });
  await expect(row).toContainText("Meldung aus einer Session");
  await expect(row).toContainText("Prozent verbraucht");
  await expect(row).toContainText("5 Stunden");
  expect(await app.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("Ein Endpoint aus den Einstellungen steht auf der Seite, ohne Adresse und Schlüssel", async ({ app, hub }) => {
  const placeholder = "beispiel-beispiel"; // kein echter Schlüssel
  const added = await hub.api<{ endpoint: { id: string } }>("/api/connections/endpoints", { body: { name: "Testmodell", kind: "llm", baseUrl: `${hub.origin}/api/health`, apiKey: placeholder, models: ["m1"] } });
  expect(added.status).toBe(201);
  await app.goto(`${hub.origin}/#/status`);
  await expect(card(app, added.body.endpoint.id).getByTestId("provider-verdict")).toHaveText("Ungeprüft");
  await app.getByRole("button", { name: "Neu prüfen", exact: true }).click();
  await expect(card(app, added.body.endpoint.id).getByTestId("provider-verdict")).toHaveText("Erreichbar");
  await expect(fact(app, added.body.endpoint.id, "auth")).toContainText("Schlüssel hinterlegt, nicht geprüft");
  const text = await app.locator(".status-page").innerText();
  expect(text).not.toContain(placeholder);
  expect(text).not.toContain(hub.origin);
});

test("Ohne Verbindung zum Hub gilt nichts als aktuell", async ({ app, hub }) => {
  await app.goto(`${hub.origin}/#/status`);
  await expect(app.getByTestId("provider-card").first()).toBeVisible();
  await app.route("**/api/**", (route) => route.abort());
  await expect(app.getByTestId("provider-offline")).toBeVisible({ timeout: 40_000 });
  await expect(app.getByTestId("provider-card").first()).toBeVisible();
  await expect(app.locator('.provider-fact[data-state="ok"]')).toHaveCount(0);
});
