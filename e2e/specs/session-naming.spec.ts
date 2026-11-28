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

test("Titel und Ursprung kürzen sich je auf eine Zeile; Antippen klappt beide aus und wieder zu (Nutzerwunsch 28.11.2026)", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "dummy", prompt: "Sehr langer ursprünglicher Auftrag der im Sitzungskopf ohne Kürzung über viele Zeilen umbrach und die Bildfläche fraß, obwohl er nur beiläufig wichtig ist" });
  await hub.api(`/api/sessions/${id}/meta`, { body: { title: "Ebenso langer Sitzungstitel der über die Zeile hinausläuft und deshalb mit Auslassung enden soll" } });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "idle");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const titel = app.locator(".session-top-title");
  const ursprung = app.locator(".session-origin");
  const kopf = app.locator(".session-topbar");
  await expect(titel).toHaveText(/Ebenso langer Sitzungstitel/);
  await expect(ursprung).toHaveText(/Sehr langer ursprünglicher Auftrag/);
  // Zugeklappt bleibt der Kopf niedrig: Titel und Ursprung sind je eine
  // Zeile mit Auslassung (vorher brach der Ursprung über ~160 px um).
  await expect(ursprung).toHaveCSS("white-space", "nowrap");
  await expect(ursprung).toHaveCSS("text-overflow", "ellipsis");
  const zu = await kopf.evaluate((el) => el.getBoundingClientRect().height);
  // Antippen klappt aus: beide Knöpfe tragen den Zustand, der Text bricht um.
  await titel.click();
  await expect(titel).toHaveAttribute("aria-expanded", "true");
  await expect(ursprung).toHaveAttribute("aria-expanded", "true");
  await expect(ursprung).toHaveCSS("white-space", "normal");
  const offen = await kopf.evaluate((el) => el.getBoundingClientRect().height);
  expect(offen, "ausgeklappt ist der Kopf höher").toBeGreaterThan(zu + 40);
  // Erneutes Antippen — diesmal auf der Ursprungszeile — klappt wieder zu.
  await ursprung.click();
  await expect(titel).toHaveAttribute("aria-expanded", "false");
  await expect(ursprung).toHaveCSS("white-space", "nowrap");
});
