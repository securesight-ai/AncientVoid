import { test, expect, openHead } from "../support/fixtures.ts";

test("Status zeigt Hub, Checkout und gebaute Oberfläche getrennt @desktop", async ({ app, hub }) => {
  const health = (await hub.api<{ deployment: { runtimeSha: string; checkoutSha: string; pwaSha: string } }>("/api/health")).body;
  expect(health.deployment.runtimeSha).toMatch(/^[a-f0-9]{40}$/);
  expect(health.deployment.pwaSha).toMatch(/^[a-f0-9]{40}$/);
  await app.goto(`${hub.origin}/#/status`);
  const card = app.getByRole("region", { name: "Ausgelieferter Stand" });
  await expect(card).toContainText(`Hub: ${health.deployment.runtimeSha.slice(0, 8)}`);
  await expect(card).toContainText(`PWA: ${health.deployment.pwaSha.slice(0, 8)}`);
});

test("Hintergrundarbeit bleibt bis zum letzten Job aktiv @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "codex", prompt: "Ein kurzer Auftrag" });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "main turn ended");
  const activity = async (job: string, state: string) => {
    const response = await hub.api(`/api/sessions/${id}/activity`, { body: { id: job, kind: "job", state, label: `Job ${job}` } });
    expect(response.status).toBe(200);
  };
  await activity("gate", "running");
  await activity("watcher", "running");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const live = app.locator(".head-live-text");
  await expect(live).toHaveText("2 Aufgaben laufen im Hintergrund");
  const jobs = (await openHead(app)).getByRole("list", { name: "Aktive Hintergrundaufgaben" });
  await expect(jobs.getByText("Job gate")).toBeVisible();
  await expect(jobs.getByText("Job watcher")).toBeVisible();
  await activity("gate", "completed");
  expect((await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status).toBe("working");
  await expect(live).toHaveText("Eine Aufgabe läuft im Hintergrund");
  await expect(jobs.getByText("Job gate")).toHaveCount(0);
  await activity("watcher", "completed");
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "last job ended");
});

/**
 * EPIC-P123 T123.7 (AC-P123-14): Ein beendeter Hintergrundlauf bleibt mit Ergebnis und Dauer an der Karte
 * sichtbar, bis ein neuer beginnt — erfolgreich wie fehlgeschlagen, auch nach einem Neuladen.
 */
test("Beendeter Hintergrundlauf bleibt mit Ergebnis und Dauer an der Karte, bis ein neuer beginnt (AC-P123-14) @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "codex", prompt: "Ergebnis bleibt stehen" });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "initial turn ended");
  const activity = (job: string, state: string) => hub.api(`/api/sessions/${id}/activity`, { body: { id: job, kind: "job", state, label: `Job ${job}` } });
  await app.goto(`${hub.origin}/#/`);
  const card = () => app.locator(".session-card").first();
  const ended = () => card().locator("[data-side=ended]");

  expect((await activity("gate", "running")).status).toBe(200);
  await expect(card().locator("[data-side=background]")).toContainText("Background Task");
  expect((await activity("gate", "completed")).status).toBe(200);
  await expect(ended()).toHaveCount(1);
  await expect(ended()).toHaveAttribute("data-result", "ok");
  await expect(ended()).toContainText(/✓ Job gate · \d+ (?:s|min)/);
  await expect(card().locator("[data-side=background]")).toHaveCount(0);

  await app.reload(); // bleibt stehen, solange kein neuer Lauf beginnt
  await expect(ended()).toHaveAttribute("data-result", "ok");

  expect((await activity("test", "running")).status).toBe(200);
  await expect(ended()).toHaveCount(0); // ein neuer Lauf beginnt
  await expect(card().locator("[data-side=background]")).toContainText("Background Task");
  expect((await activity("test", "failed")).status).toBe(200);
  await expect(ended()).toHaveAttribute("data-result", "failed");
  await expect(ended()).toContainText(/✗ Job test · \d+ (?:s|min)/);
  await expect(card().locator("[data-side=background]")).toHaveCount(0);
  await app.reload();
  await expect(ended()).toHaveAttribute("data-result", "failed");
});

test("Abgelehnter Codex-Auftrag zeigt Fehler und lässt sich abbrechen @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "codex", prompt: "Erster Auftrag" });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "initial turn ended");
  const ack = await hub.api<{ ok: boolean }>(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "REJECT_START" } });
  expect(ack.status).toBe(422);
  expect(ack.body.ok).toBe(false);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const banner = app.getByRole("status", { name: "Session benötigt Entscheidung" });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("button", { name: "An andere Session übergeben…" })).toBeEnabled();
  await banner.getByRole("button", { name: "Abbrechen", exact: true }).click();
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "stopped", "user stopped");
});

test.describe("Automatische Wiederaufnahme scheitert sichtbar", () => {
  test.use({ hubOptions: { dummyAutoStop: 0, interruptedDummy: { resume: true, auto: true, failResume: true } } });
  test("nach technischem Abbruch kann die Aufgabe übergeben werden @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy", prompt: "Fortzusetzende Aufgabe" });
    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "P27: worker transport lost" } });
    await hub.until(async () => (await hub.events(id)).some(e => e.payload.kind === "session.recovery_blocked"), "failed automatic resume recorded");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const banner = app.getByRole("status", { name: "Session benötigt Entscheidung" });
    await expect(banner).toContainText("Wiederaufnahme fehlgeschlagen");
    await banner.getByRole("button", { name: "An andere Session übergeben…" }).click();
    await app.getByLabel("Ziel-Provider").selectOption("codex");
    await expect(app.getByLabel("Übergabetext")).not.toHaveValue("");
    await app.locator(".handover-form").getByRole("button", { name: "Übergeben", exact: true }).click();
    await hub.until(async () => (await hub.events(id)).some(e => e.payload.kind === "session.handover_out"), "handover recorded");
    await expect(app).not.toHaveURL(new RegExp(id));
  });
});
