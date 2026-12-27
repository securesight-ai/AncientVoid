import type { SessionRecord } from "@ancientvoid/contracts";
import { test, expect } from "../support/fixtures.ts";

test("P90 zeigt den Ursprung nach dem Umbenennen und hält ihn bei der Übergabe fest", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "dummy", prompt: "Ursprünglicher Plan für die Übersicht" });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(app.locator(".session-origin")).toHaveText("Ursprung · Ursprünglicher Plan für die Übersicht");
  await app.getByLabel("Weitere Aktionen").click();
  await app.getByRole("button", { name: "Umbenennen", exact: true }).click();
  await app.getByLabel("Neuer Titel").fill("Aktueller Fokus");
  await app.locator(".rename-form").getByRole("button").click();
  await expect(app.locator(".session-top-title")).toHaveText("Aktueller Fokus");
  await expect(app.locator(".session-origin")).toContainText("Ursprünglicher Plan");
  const handover = await hub.api<SessionRecord>(`/api/sessions/${id}/handover`, { body: { adapter: "codex", prompt: "Cache-Invaliderung überarbeiten" } });
  expect(handover.status, JSON.stringify(handover.body)).toBe(201);
  await app.goto(`${hub.origin}/#/sessions/${handover.body.id}`);
  await expect(app.locator(".session-top-title")).toHaveText("Cache-Invaliderung überarbeiten");
  await expect(app.locator(".session-origin")).toContainText("Ursprünglicher Plan");
  await expect(app.locator(".session-handover-mark")).toHaveAttribute("title", "Übergabe");
  expect((await hub.api(`/api/sessions/${handover.body.id}/stop`, { body: {} })).status).toBe(200);
  await hub.restart();
  const restored = await hub.api<SessionRecord>(`/api/sessions/${handover.body.id}`);
  expect(restored.body).toMatchObject({
    originIntent: "Ursprünglicher Plan für die Übersicht",
    focus: { text: "Cache-Invaliderung überarbeiten", source: "handoff" },
    handoverFrom: id,
  });
});

test("der Titel lässt Platz für die Steuerung; Antippen zeigt Titel und Ursprung komplett", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "dummy", prompt: "Sehr langer ursprünglicher Auftrag der im Sitzungskopf ohne Kürzung über viele Zeilen umbrach und die Bildfläche fraß, obwohl er nur beiläufig wichtig ist" });
  // Titel underhalb des 80-Zeichen-Limits (session-manager-workspace.ts
  // kürzt beim Speichern) — lang genug, um im Kopf auf eine Zeile zu kürzen.
  await hub.api(`/api/sessions/${id}/meta`, { body: { title: "Langer Sitzungstitel der im Kopf gekürzt wird und im Modal komplett steht" } });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const titel = app.locator(".session-top-title");
  const ursprung = app.locator(".session-origin");
  const kopf = app.locator(".session-topbar");
  const modal = app.locator('[data-testid="session-title-modal"]');
  await expect(titel).toHaveText(/Langer Sitzungstitel/);
  await expect(ursprung).toHaveText(/Sehr langer ursprünglicher Auftrag/);
  // Zugeklappt bleibt der Kopf niedrig: Titel und Ursprung sind je eine
  // Zeile mit Auslassung (vorher brach der Ursprung über ~160 px um).
  await expect(ursprung).toHaveCSS("white-space", "nowrap");
  await expect(ursprung).toHaveCSS("text-overflow", "ellipsis");
  // Der Titel läuft eine Stufe kleiner als der Kopf (Nutzerwunsch 29.11.2026).
  const titelPx = await titel.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const kopfPx = await kopf.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(titelPx, "Titel kleiner als der Kopf").toBeLessThan(kopfPx);
  const titleBox = (await titel.boundingBox())!;
  const headerBox = (await kopf.boundingBox())!;
  expect(titleBox.width).toBeGreaterThan(40);
  for (const selector of [".session-controls", ".session-menu summary"]) {
    const actionBox = (await kopf.locator(selector).boundingBox())!;
    expect(actionBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width - 1);
    expect(actionBox.x + actionBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
  }
  const zu = await kopf.evaluate((el) => el.getBoundingClientRect().height);
  // Antippen öffnet das Modal: kompletter Titel und Ursprung, umgebrochen —
  // der Kopf selbst bleibt niedrig, der lange Text lebt im Modal.
  await titel.click();
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("Langer Sitzungstitel der im Kopf gekürzt wird und im Modal komplett steht");
  await expect(modal).toContainText("Sehr langer ursprünglicher Auftrag der im Sitzungskopf ohne Kürzung");
  const offen = await kopf.evaluate((el) => el.getBoundingClientRect().height);
  expect(offen, "der Kopf bleibt niedrig, solange das Modal offen ist").toBeLessThan(zu + 40);
  // Erst wenn die Fokusfalle greift, hängt auch der Esc-Listener (gleicher
  // Effect-Flush) — sonst presst man Esc ins Leere (Flake, repeat-each=3).
  await expect(modal).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  // Die Ursprungszeile öffnet dasselbe Modal.
  await ursprung.click();
  await expect(modal).toBeVisible();
  await expect(modal).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
});

test("der Sitzungstitel öffnet Harness, Modell, Berechtigungsmodus und Restkontingent", async ({ app, hub }) => {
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
  await app.locator(".session-top-title").click();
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

test("Titel klappt den vollständigen Startprompt auch bei einem Blob auf @desktop", async ({ app, hub }) => {
  const prompt = "Hallo!\n\n- Prüfe den Sitzungsfilter\n" + "Langer Testinhalt ".repeat(310) + "\nEnde des ersten Auftrags.";
  const id = await hub.createSession({ adapter: "dummy", prompt });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(app.locator(".session-top-title")).toHaveText("Prüfe den Sitzungsfilter");
  await app.locator(".session-top-heading").click();
  const modal = app.getByTestId("session-title-modal");
  await modal.getByText("Startprompt", { exact: true }).click();
  await expect(modal.locator("details pre")).toHaveText(prompt);
});
