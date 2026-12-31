import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P15 T15.2 / ADR-0033: Modus und Modell einer Session in der App wählen
 * und im persistenten Worker wechseln. Die Antwort des nächsten Zugs meldet
 * die Werte, die in der CLI-Attrappe tatsächlich gelten.
 */
test.describe("Modus und Modell", () => {
  const inits = async (hub: { events: (id: string) => Promise<{ summary: string; payload: Record<string, unknown> }[]> }, id: string) =>
    (await hub.events(id)).filter((e) => e.summary === "claude: system/init").map((e) => e.payload as { model?: string; permissionMode?: string });

  async function open(app: Page, origin: string, id: string) {
    await app.goto(`${origin}/#/sessions/${id}`);
    await app.locator(".dock-actions .composer-input").first().focus();
    await expect(app.getByLabel("Modus")).toBeVisible();
  }

  test("eine neue Claude-Session läuft ohne Auswahl im Auto-Modus (AC-P15-1)", async ({ hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await inits(hub, id)).length > 0, "init event");
    expect((await inits(hub, id))[0]).toMatchObject({ permissionMode: "auto" });
  });

  test("Modus und Modell wechseln in der App; der nächste Zug nutzt beides (AC-P15-2)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);
    await expect(app.getByLabel("Modus")).toHaveValue("auto");

    await app.getByLabel("Modus").selectOption("plan");
    await expect.poll(async () => ((await hub.events(id)).find((e) => (e.payload as { kind?: string }).kind === "session.configured")?.payload as { permissionMode?: string } | undefined)?.permissionMode).toBe("plan");
    await app.getByLabel("Modell").selectOption("opus");
    await expect.poll(async () => (await hub.events(id)).some(e => e.payload.kind === "session.configured" && e.payload.model === "opus")).toBe(true);

    const before = (await inits(hub, id)).length;
    await app.getByPlaceholder("Antworten…").fill("PRUEFE_EINSTELLUNGEN");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).some(e => e.type === "assistant" && e.summary.includes("Claude opus · Modus plan")), "neues Modell und neuer Modus im zweiten Zug");
    expect(await inits(hub, id)).toHaveLength(before);
  });

  /** EPIC-P122 / ADR-0158: Versionen im Dropdown und die Effort-Stufe — gewählt beim Start, sichtbar in der App, wirksam im Prozess. */
  test("neue Modelle mit Version und die Effort-Stufe der Session (EPIC-P122)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "claude-opus-5-6", args: { effort: "high" } });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);
    expect(await app.getByLabel("Modell").locator("option").allTextContents()).toEqual(expect.arrayContaining(["Opus 5.6", "Sonnet 5.6", "Fable 5.2", "Haiku 5.5"]));
    await expect(app.getByLabel("Effort")).toHaveValue("high");
    await expect(app.getByLabel("Effort").locator("option")).toContainText(["Standard (medium)", "low", "medium", "high", "xhigh", "max"]);

    await app.getByPlaceholder("Antworten…").fill("PRUEFE_EINSTELLUNGEN");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant" && e.summary.includes("Effort high")), "Stufe im Prozess");

    // Zurück auf den Standard: das Journal hält die Wahl fest, die Auswahl zeigt „Standard“.
    await app.locator(".dock-actions .composer-input").first().focus();
    await app.getByLabel("Effort").selectOption("");
    await expect.poll(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.configured" && e.payload.effort === null)).toBe(true);
    await app.reload();
    await app.locator(".dock-actions .composer-input").first().focus();
    await expect(app.getByLabel("Effort")).toHaveValue("");
  });

  test("eine Stufe, die das Modell nicht kennt, startet nichts (AC-P122-3)", async ({ hub }) => {
    await expect(hub.createSession({ adapter: "claude", prompt: "Hallo", model: "claude-opus-5-6", args: { effort: "ultra" } })).rejects.toThrow(/Effort/);
  });

  test("der Wechsel überlebt das Neuladen der Seite (AC-P15-3)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);
    await app.getByLabel("Modus").selectOption("manual");
    await expect.poll(async () => (await hub.events(id)).some((e) => (e.payload as { kind?: string }).kind === "session.configured")).toBe(true);
    await app.reload();
    await app.locator(".dock-actions .composer-input").first().focus();
    await expect(app.getByLabel("Modus")).toHaveValue("manual");
  });

  /** BUG-0484: Der Hub nimmt nach dem Kill keinen Prozess an — der nächste Zug startet neu und muss den Modus der Session tragen. */
  test("der Modus der Session gilt auch für den ersten Zug nach einem Hub-Neustart (BUG-0484)", async ({ hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo", args: { permissionMode: "plan" } });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    const before = (await inits(hub, id)).length;

    await hub.restart();
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.recovered"), "recovered");
    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "PRUEFE_EINSTELLUNGEN" } });
    await hub.until(async () => (await inits(hub, id)).length > before, "neuer Prozess nach dem Neustart");
    expect((await inits(hub, id))[before]).toMatchObject({ permissionMode: "plan" });
  });

  /**
   * BUG-0488: „Alles erlauben“ gilt sofort im laufenden Prozess. Die Attrappe antwortet wie die echte CLI
   * (live 27.12.2026 an 2.1.353): ohne die Einwilligung beim Start lehnt sie den Wechsel ab.
   */
  test("„Alles erlauben“ gilt sofort im laufenden Prozess — zurück auf „Auto“ fragt das Werkzeug wieder (BUG-0488)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);
    const prozesse = (await inits(hub, id)).length;

    await app.getByLabel("Modus").selectOption("bypassPermissions");
    await expect(app.getByLabel("Modus")).toHaveValue("bypassPermissions");
    await expect.poll(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.configured" && e.payload.permissionMode === "bypassPermissions")).toBe(true);

    await app.getByPlaceholder("Antworten…").fill("WERKZEUG GEFAHR PRUEFE_EINSTELLUNGEN");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant" && e.summary.includes("Modus bypassPermissions")), "der laufende Prozess meldet den Modus");
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "tool_result"), "das Werkzeug lief");
    expect((await hub.api("/api/approvals")).body).toHaveLength(0);
    await expect(app.locator(".session-approvals .approval-card")).toHaveCount(0);
    expect(await inits(hub, id)).toHaveLength(prozesse);

    await app.locator(".dock-actions .composer-input").first().focus();
    await app.getByLabel("Modus").selectOption("auto");
    await expect(app.getByLabel("Modus")).toHaveValue("auto");
    await app.getByPlaceholder("Antworten…").fill("WERKZEUG");
    await app.getByRole("button", { name: "Senden" }).click();
    await expect(app.locator(".session-approvals .approval-card")).toBeVisible();
  });

  test("Adapter ohne wählbaren Modus zeigen keine Auswahl", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".dock-stack")).toBeVisible();
    await expect(app.getByLabel("Modus")).toHaveCount(0);
    await expect(app.getByLabel("Modell")).toHaveCount(0);
  });

  /**
   * EPIC-P117 T117.6 / ADR-0155 §2: die Einmalwahl „Nur diese Nachricht“ neben der dauerhaften Wahl.
   * Bewiesen am Stand-in: `system/init` und die Antwort nennen das `--model` des Prozesses, der den
   * Zug geführt hat. T117.20: die drei Fälle laufen auch im Projekt tablet und desktop.
   */
  test("„Nur diese Nachricht“ steht nur bereit, wenn der Adapter die Einmalwahl meldet (EPIC-P117 T117.6) @tablet @desktop", async ({ app, hub }) => {
    const dummy = await hub.createSession({ adapter: "dummy" });
    await app.goto(`${hub.origin}/#/sessions/${dummy}`);
    await expect(app.locator(".dock-stack")).toBeVisible();
    await expect(app.getByLabel("Nur diese Nachricht")).toHaveCount(0);

    const claude = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "opus" });
    await hub.until(async () => (await hub.events(claude)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, claude);
    const einmal = app.getByLabel("Nur diese Nachricht");
    await expect(einmal).toBeVisible();
    await expect(einmal.locator("option")).toContainText(["Dauerhafte Wahl", "Fable", "Opus", "Sonnet", "Haiku"]);
    // Ausgeblendete Steuerung: die vorbereitete Wahl bleibt sichtbar und lässt sich aufheben — sie wirkt auf die nächste Nachricht.
    await einmal.selectOption("sonnet");
    await app.locator(".dock-toggle").click();
    const vorbereitet = app.getByTestId("turn-model-prepared");
    await expect(vorbereitet).toContainText("Nur diese Nachricht: sonnet");
    await vorbereitet.getByRole("button", { name: "Einmalwahl aufheben" }).click();
    await expect(vorbereitet).toHaveCount(0);
    await app.locator(".dock-toggle").click();
    await expect(einmal).toHaveValue("");
    // K10: ohne Verbindung ist die Wahl gesperrt wie der Versand.
    await app.context().setOffline(true);
    await expect(einmal).toBeDisabled();
    await app.context().setOffline(false);
    await expect(einmal).toBeEnabled();
  });

  test("Nur diese Nachricht: der Zug läuft auf B, der nächste reguläre Zug wieder auf A — die Wahl bleibt nicht hängen (EPIC-P117 T117.6, AC-P117-1) @tablet @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "opus" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Session ruhig");
    await open(app, hub.origin, id);
    const einmal = app.getByLabel("Nur diese Nachricht");
    const echo = (model: string) => async () =>
      (await hub.events(id)).some((e) => e.payload.kind === "session.steer" && e.payload.steerKind === "prompt" && e.payload.ok === true && e.payload.model === model);

    await einmal.selectOption("sonnet");
    await app.getByPlaceholder("Antworten…").fill("EINMAL_B");
    await app.getByRole("button", { name: "Senden" }).click();
    // Das Echo des Hubs meldet die Wahl angenommen; die Auswahl steht wieder auf der dauerhaften Wahl.
    await expect.poll(echo("sonnet")).toBe(true);
    await expect(einmal).toHaveValue("");
    await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length >= 2, "Antwort auf B");
    await expect(app.locator(".event.own").filter({ hasText: "EINMAL_B" })).toContainText("mit sonnet");

    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Session ruhig");
    await expect(app.getByRole("button", { name: "Senden" })).toBeVisible();
    await app.getByPlaceholder("Antworten…").fill("WEITER_A");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length >= 3, "Antwort auf A");

    expect((await inits(hub, id)).map((i) => i.model)).toEqual(["opus", "sonnet", "opus"]);
    expect((await hub.api<{ model: string | null }>(`/api/sessions/${id}`)).body.model).toBe("opus");
    await expect(app.locator(".event.own").filter({ hasText: "WEITER_A" })).not.toContainText("mit sonnet");
  });

  test("Nur diese Nachricht bei laufendem Zug: der Hub lehnt ab, Text und Wahl bleiben, der Grund steht da (EPIC-P117 T117.6) @tablet @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "opus" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Session ruhig");
    await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "LANGSAM" } });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "working", "Zug läuft");
    await open(app, hub.origin, id);

    await app.getByLabel("Nur diese Nachricht").selectOption("sonnet");
    await app.getByPlaceholder("Antworten…").fill("TROTZDEMN_B");
    await app.getByTestId("send-queue").click();
    await expect(app.locator(".reply-error")).toContainText("Die Einmalwahl braucht eine ruhige Session");
    await expect(app.getByPlaceholder("Antworten…")).toHaveValue("TROTZDEMN_B");
    await expect(app.getByLabel("Nur diese Nachricht")).toHaveValue("sonnet");
  });

  test("beim Anlegen lässt sich der Modus wählen", async ({ app, hub }) => {
    await app.goto(hub.origin);
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Adapter").selectOption("claude");
    await expect(app.getByLabel("Modus")).toBeVisible();
    await expect(app.getByLabel("Modus").locator("option")).toContainText(["Standard des Hubs", "auto", "manual", "plan"]);
  });

  test("die gewählte Adapter-Wahl überlebt Neuladen und Rückkehr — sie gilt ab dem Klick, nicht erst ab dem Start (BUG-0105, EPIC-P35 T35.2)", async ({ app, hub }) => {
    await app.goto(hub.origin);
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByRole("combobox", { name: "Adapter", exact: true }).selectOption("codex");
    await app.reload();
    await app.getByRole("button", { name: "Neue Session" }).click();
    await expect(app.getByRole("combobox", { name: "Adapter", exact: true })).toHaveValue("codex");

    // Auch über Navigation (Remount ohne Reload) bleibt die Wahl stehen.
    await app.getByRole("combobox", { name: "Adapter", exact: true }).selectOption("pi");
    await app.locator(".dock").getByRole("button", { name: "Start", exact: true }).click();
    await app.getByRole("button", { name: "Neue Session" }).click();
    await expect(app.getByRole("combobox", { name: "Adapter", exact: true })).toHaveValue("pi");
  });
});

for (const [adapter, model] of [["opencode", "opencode/big-pickle"], ["pi", "evo/qwen-e2e"]] as const) {
  test(`${adapter} Modellwechsel im nächsten Zug behält die Session`, async ({ app, hub }) => {
    const id = await hub.createSession({ adapter, model: "e2e/initial", prompt: "Hallo" });
    await hub.until(async () => (await hub.events(id)).some(e => e.type === "assistant"), "erste Antwort");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.locator(".dock-actions .composer-input").first().focus();
    const select = app.getByLabel("Modell", { exact: true });
    await expect(select).toHaveValue("e2e/initial");
    await select.selectOption(model);
    await hub.until(async () => (await hub.events(id)).some(e => e.payload.kind === "session.configured" && e.payload.model === model), "Modell gespeichert");
    await app.reload();
    await expect(select).toHaveValue(model);
    await app.getByPlaceholder("Antworten…").fill("PRUEFE_MODELL");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).some(e => e.type === "assistant" && e.summary.includes(model) && e.summary.includes("(fortgesetzt)")), "neues Modell mit bestehender Session");
  });
}

test("Evo zeigt Phase und Balken, den Grund eines Scheiterns und Bereitschaft nach erneutem Start", async ({ app, hub }) => {
  const model = "av-evo/nemochonk-nano-95b-a7b";
  const id = await hub.createSession({ adapter: "claude", prompt: "Hallo" });
  await hub.until(async () => (await hub.events(id)).some(e => e.type === "assistant"), "erste Antwort");
  await app.route("**/api/adapters/claude/models", route => route.fulfill({ json: { models: [{ id: model }] } }));
  let attempts = 0;
  await app.route("**/api/inference/evo", route => {
    expect(route.request().postDataJSON()).toEqual({ model: "nemochonk-nano-95b-a7b" });
    // Was der Pool ablehnt, beginnt mit „Evo: “; im Formular steht der Grund ohne diesen Knoten.
    return route.fulfill({ contentType: "application/x-ndjson",
      body: '{"line":"Warte auf die Speicherprüfung"}\n{"line":"Prüfe Grafikspeicher und laufende Modelle"}\n' + (++attempts === 1
        ? '{"error":"Evo: Zu wenig Grafikspeicher für NemoChonk Nano 95B: braucht ca. 54 GiB, frei sind 30 GiB."}\n'
        : '{"seconds":45}\n{"line":"Lädt das Modell"}\n{"line":"Probelauf"}\n{"ready":true}\n') });
  });
  await app.goto(hub.origin + "/#/sessions/" + id);
    await app.locator(".dock-actions .composer-input").first().focus();
  await app.getByLabel("Modell", { exact: true }).selectOption(model);
  const start = app.locator(".evo-start");
  await expect(start.getByRole("alert")).toHaveText("Zu wenig Grafikspeicher für NemoChonk Nano 95B: braucht ca. 54 GiB, frei sind 30 GiB.");
  await expect(start.getByRole("progressbar", { name: model })).toHaveCount(0);
  // Nach dem Fehler steht keine Phase mehr da — die letzte Zeile las sich sonst wie „es geht weiter“.
  await expect(start.locator(".dim")).toHaveCount(0);
  await app.getByRole("button", { name: "Erneut starten" }).click();
  await expect(start.getByRole("progressbar", { name: model })).toBeVisible();
  await expect(start.locator(".dim")).toHaveCount(0);
  await expect(start.getByText(model + " · Bereit")).toBeVisible();
});

test("Modell nach Aufgabe aus dem Katalog wählen, ohne den Standard zu überschreiben", async ({ app, hub }) => {
  const ids = ["standard", "local/deepseek-r1", "local/qwen3.8-flash", "local/muse-glimmer"];
  await app.route("**/api/adapters/claude/models", route => route.fulfill({ json: {
    models: ids.map(id => ({ id })), defaultModel: "standard",
  } }));
  await app.goto(hub.origin + "/#/neu");
  await app.getByRole("combobox", { name: "Adapter", exact: true }).selectOption("claude");
  const select = app.getByRole("combobox", { name: "Modell", exact: true });
  await expect(select).toHaveValue("standard");
  await app.getByText("Nach Aufgabe wählen", { exact: true }).click();
  for (const [index, role] of ["Planung", "Coding", "Steuerung"].entries()) {
    await app.getByRole("button", { name: role + " · " + ids[index + 1] }).click();
    await expect(select).toHaveValue(ids[index + 1]!);
  }
  await select.selectOption("standard");
  await expect(select).toHaveValue("standard");
});
