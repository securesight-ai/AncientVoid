import type { SessionRecord } from "@ancientvoid/contracts";
import { test, expect, openHead, headAction } from "../support/fixtures.ts";

test("P90 zeigt den Ursprung nach dem Umbenennen und hält ihn bei der Übergabe fest", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "dummy", prompt: "Ursprünglicher Plan für die Übersicht" });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect((await openHead(app)).locator(".head-origin")).toHaveText("UrsprungUrsprünglicher Plan für die Übersicht");
  await headAction(app, "Umbenennen");
  await app.getByLabel("Neuer Titel").fill("Aktueller Fokus");
  await app.locator(".rename-form").getByRole("button").click();
  await expect(app.locator(".head-name b")).toHaveText("Aktueller Fokus");
  await expect((await openHead(app)).locator(".head-origin")).toContainText("Ursprünglicher Plan");
  const handover = await hub.api<SessionRecord>(`/api/sessions/${id}/handover`, { body: { adapter: "codex", prompt: "Cache-Invaliderung überarbeiten" } });
  expect(handover.status, JSON.stringify(handover.body)).toBe(201);
  await app.goto(`${hub.origin}/#/sessions/${handover.body.id}`);
  await expect(app.locator(".head-name b")).toHaveText("Cache-Invaliderung überarbeiten");
  await expect((await openHead(app)).locator(".head-origin")).toContainText("Ursprünglicher Plan");
  await expect(app.locator(".head-facts").getByRole("link", { name: /Quell-Session/ })).toHaveAttribute("href", new RegExp(id));
  expect((await hub.api(`/api/sessions/${handover.body.id}/stop`, { body: {} })).status).toBe(200);
  await hub.restart();
  const restored = await hub.api<SessionRecord>(`/api/sessions/${handover.body.id}`);
  expect(restored.body).toMatchObject({
    originIntent: "Ursprünglicher Plan für die Übersicht",
    focus: { text: "Cache-Invaliderung überarbeiten", source: "handoff" },
    handoverFrom: id,
  });
});

test("der Kopf bleibt eine Zeile, auch mit langem Titel; die Sitzungsdetails zeigen Titel und Ursprung komplett", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "dummy", prompt: "Sehr langer ursprünglicher Auftrag der im Sitzungskopf ohne Kürzung über viele Zeilen umbrach und die Bildfläche fraß, obwohl er nur beiläufig wichtig ist" });
  // Titel unterhalb des 80-Zeichen-Limits (session-manager-workspace.ts kürzt beim Speichern).
  await hub.api(`/api/sessions/${id}/meta`, { body: { title: "Langer Sitzungstitel der im Kopf gekürzt wird und im Modal komplett steht" } });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const titel = app.locator(".head-name b");
  const zeile = app.locator(".head-bar");
  const modal = app.getByTestId("session-title-modal");
  await expect(titel).toHaveText(/Langer Sitzungstitel/);
  await expect(titel).toHaveCSS("white-space", "nowrap");
  await expect(titel).toHaveCSS("text-overflow", "ellipsis");
  // ADR-0185: eine Zeile, und rechts vom Titel ist noch Platz für die Ansichten.
  const [t, z, v] = await Promise.all([app.locator(".head-title").boundingBox(), zeile.boundingBox(), app.locator(".head-views").boundingBox()]);
  expect(z!.height).toBeLessThanOrEqual(72);
  expect(t!.width).toBeGreaterThan(120);
  expect(v!.x).toBeGreaterThanOrEqual(t!.x + t!.width - 1);
  expect(v!.x + v!.width).toBeLessThanOrEqual(z!.x + z!.width + 1);
  await (await openHead(app)).locator(".head-origin").click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("Langer Sitzungstitel der im Kopf gekürzt wird und im Modal komplett steht");
  await expect(modal).toContainText("Sehr langer ursprünglicher Auftrag der im Sitzungskopf ohne Kürzung");
  // Erst wenn die Fokusfalle greift, hängt auch der Esc-Listener (gleicher
  // Effect-Flush) — sonst presst man Esc ins Leere (Flake, repeat-each=3).
  await expect(modal).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
});

test("die Sitzungsdetails nennen Harness, Modell, Berechtigungsmodus und Restkontingent", async ({ app, hub }) => {
  const result = await hub.api<SessionRecord>("/api/sessions", {
    body: { project: hub.alpha, adapter: "claude", model: "sonnet", permissionMode: "plan", prompt: "Titel-Details" },
  });
  expect(result.status).toBe(201);
  const resetsAt = "2026-12-01T00:00:00.000Z";
  await app.route("**/api/adapters/claude/usage", (route) => route.fulfill({
    json: {
      adapterId: "claude", supported: true, observedAt: "2026-11-30T12:00:00.000Z",
      quota: { windows: [{ id: "five_hour", utilization: 0.2, resetsAt }, { id: "seven_day", utilization: 0.6, resetsAt }] },
    },
  }));
  await app.goto(`${hub.origin}/#/sessions/${result.body.id}`);
  await (await openHead(app)).locator(".head-origin").click();
  const dialog = app.getByRole("dialog", { name: "Sitzungsdetails" });
  const detail = (label: string) => dialog.locator(".kv-row").filter({ has: app.getByText(label, { exact: true }) }).locator("dd");
  await expect(detail("Harness")).toHaveText("claude · CLI");
  await expect(detail("Modell")).toHaveText(/sonnet/);
  // Die Claude-Attrappe meldet nach dem Start den tatsächlich laufenden Modus.
  await expect(detail("Berechtigungsmodus")).toHaveText("auto");
  await expect(detail("Loop")).toHaveText("kein Loop");
  await expect(detail("Kontingent (Adapter-weit)")).toContainText("5h: 80 % frei");
  await expect(detail("Kontingent (Adapter-weit)")).toContainText("7d: 40 % frei");
});

test("Sitzungsdetails klappen den vollständigen Startprompt auch bei einem Blob auf @desktop", async ({ app, hub }) => {
  const prompt = "Hallo!\n\n- Prüfe den Sitzungsfilter\n" + "Langer Testinhalt ".repeat(310) + "\nEnde des ersten Auftrags.";
  const id = await hub.createSession({ adapter: "dummy", prompt });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(app.locator(".head-name b")).toHaveText("Prüfe den Sitzungsfilter");
  await (await openHead(app)).locator(".head-origin").click();
  const modal = app.getByTestId("session-title-modal");
  await modal.getByText("Startprompt", { exact: true }).click();
  await expect(modal.locator("details pre")).toHaveText(prompt);
});
