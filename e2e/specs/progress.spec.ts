import { test, expect, sessionTab, openHead, closeHead, expectHeadFacts, statusPill } from "../support/fixtures.ts";

test.describe("Fortschritt und Kontingent im Lauf", () => {
  test("mit Plan: Ring, Zähler und Restzeit, danach steht da, was offen blieb @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "PLAN WARTE8" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const head = app.locator(".head");
    const panel = await openHead(app);
    // Erster Stand: Anteil ja, Restzeit nein — ein Stand allein hat keine Geschwindigkeit (BUG-0062).
    await expect(head).toHaveAttribute("style", /--p: 25/);
    await expect(app.locator(".head-count")).toContainText("1 von 4");
    await expect(panel.locator(".head-lead")).not.toContainText(/Noch etwa|Gleich fertig/);
    // Zweiter Stand 1,5 s später: jetzt gibt es eine Geschwindigkeit und damit eine Restzeit.
    await expect(head).toHaveAttribute("style", /--p: 50/);
    await expect(app.locator(".head-count")).toContainText("2 von 4");
    await expect(panel.locator(".head-lead")).toContainText(/Noch etwa|Gleich fertig/);
    await expect(statusPill(app)).toHaveAttribute("data-status", "idle", { timeout: 20_000 });
    await expect(app.locator(".head-count")).toHaveCount(0);
    await expect(app.locator(".head-live-text")).toHaveText("Bereit, noch 2 offen");
  });

  test("ohne Plan: der Ring kreist nur, keine erfundene Prozentzahl", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Arbeite WARTE4" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".head")).toHaveAttribute("data-state", "working");
    await expect(app.locator(".head")).toHaveAttribute("data-plan", "none");
    await expect(app.locator(".head-count")).toHaveCount(0);
    const panel = await openHead(app);
    await expect(panel).toContainText("Für diesen Auftrag gibt es keine Aufgabenliste.");
    await expect(panel.locator(".head-lead")).not.toContainText("%");
  });

  test("Lauf-Messwerte: nach 5 Zügen schätzt der Hub die Restzeit, davor steht keine Zahl da (T21.3)", async ({ app, hub }) => {
    const idle = async (id: string) => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle";
    const id = await hub.createSession({ adapter: "opencode", prompt: "Messung eins WARTE2" });
    await hub.until(() => idle(id), "turn 1 idle");
    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Messung zwei WARTE2" } });
    await hub.until(() => idle(id), "turn 2 idle");
    await hub.until(async () => (await hub.api<{ turns: unknown[] }>(`/api/sessions/${id}/turns`)).body.turns.length === 2, "2 Züge gemessen");

    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Messung drei WARTE12" } });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect((await openHead(app)).locator(".head-estimate")).toHaveCount(0);

    for (const n of [4, 5, 6]) {
      await hub.until(() => idle(id), `turn ${n - 1} idle`);
      await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: `Messung ${n} WARTE2` } });
    }
    await hub.until(() => idle(id), "turn 6 idle");
    const turns = (await hub.api<{ turns: { outcome: string; durationMs: number }[] }>(`/api/sessions/${id}/turns`)).body.turns;
    expect(turns.length).toBeGreaterThanOrEqual(5);
    expect(turns.every((t) => t.outcome === "ok" && t.durationMs > 0)).toBe(true);
    const est = (await hub.api<{ state: string; n: number; medianMs: number }>(`/api/sessions/${id}/estimate`)).body;
    expect(est).toMatchObject({ state: "ok" });
    expect(est.n).toBeGreaterThanOrEqual(5);

    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Messung sieben WARTE12" } });
    await app.reload();
    await expect((await openHead(app)).locator(".head-estimate")).toContainText(/≈ noch .+ · typisch .+ · \d+ Läufe, (diese Session|dieser Harness|dieses Modell)/);
  });

  test("die ganze Session-Ansicht trägt den aktiven Rahmen wie die Übersichtskarte", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Rahmen WARTE6" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    // Same class language as the overview card (st-working) — visible on
    // every tab, not just the small status pill.
    await expect(app.locator(".session-live.st-working")).toHaveCount(1);
    await expect(app.locator(".head")).toHaveAttribute("data-status", "idle", { timeout: 20_000 });
    await expect(app.locator(".session-live.st-working, .session-live.st-waiting")).toHaveCount(0);
  });

  test("das Kontingent zeigt, was der Provider meldet", async ({ app, hub }) => {
    const ok = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/sessions/${ok}`);
    // EPIC-P43 T43.4 (Kleinkram-Regel 1): ohne Meldung schweigt der Kopf, der Bericht nennt es.
    const facts = (await openHead(app)).locator(".head-facts");
    await expect(facts).toContainText("Tokens");
    await expect(facts.locator(".run-quota")).toHaveCount(0);
    await closeHead(app);
    await sessionTab(app, "Bericht");
    await expect(app.locator(".kv-row").filter({ hasText: "Kontingent" })).toContainText(/unbekannt|keine Meldung/);

    const limited = await hub.createSession({ adapter: "opencode", prompt: "Bitte KONTINGENT" });
    await app.goto(`${hub.origin}/#/sessions/${limited}`);
    // BUG-0375: Der Provider nannte 15:00:00 in Pekinger Zeit — die Zeile rechnet in die Zone des
    // Geräts. Die Erwartung rechnet im Browser nach, damit sie nicht an der Zone des Runners hängt.
    const freiAb = await app.evaluate((iso) =>
      new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso)),
      "2026-09-23T07:00:00Z",
    );
    // Ein erschöpftes Kontingent steht schon in der Zeile — nicht erst hinter einem Tipp.
    await expect(app.locator(".head-hint")).toHaveText("5 h: erschöpft");
    await expectHeadFacts(app, `5 h: erschöpft · frei ab ${freiAb}`);
  });

  test("Kontextfenster im Kopf: pi meldet Füllung und Fenstergröße (ADR-0032)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "pi", prompt: "kurzer Lauf" });
    // pi.usage trägt die gemeldete Füllung, pi.model die Fenstergröße —
    // erst wenn beide da sind, darf der Balken etwas füllen (nicht raten).
    await hub.until(async () => (await hub.events(id)).some((e) => (e.payload as { kind?: string }).kind === "pi.usage"), "usage gemeldet");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    // Die Modell-Ansage (pi.model) steht im aufgeklappten Kopf, nicht erst im Verlauf.
    await expectHeadFacts(app, /\d+ % belegt/, /[\d.]+ Tokens verarbeitet/, "evo/qwen-e2e");
  });
});
