import { test, expect, sessionTab } from "../support/fixtures.ts";

/**
 * EPIC-P43 T43.4: der Chat in Zügen. Die Arbeit eines Zugs (Werkzeugschritte) faltet sich zu einer Zeile,
 * Antippen klappt sie auf, ein Schritt zeigt Ein- und Ausgabe. Dazu die Statuszeile (nur Gemessenes),
 * die vier Reiter und das einzeilige Antwortfeld. Die Zug-Regeln je Adapter prüft turns.test.ts.
 */
test.describe("Chat in Zügen (EPIC-P43 T43.4)", () => {
  test("Auge wechselt im Chat zum vollständigen Stream und zurück @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Lies alles GROSS" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const eye = app.getByTestId("chat-stream-toggle").first();
    const fold = app.getByTestId("chat-last-toggle").first();
    await fold.click();
    await expect(app.locator(".event.assistant").last()).toHaveAttribute("data-folded", "true");
    await fold.click();
    await expect(app.locator(".event.assistant").last()).not.toHaveAttribute("data-folded", "true");
    await expect(eye).toHaveAttribute("aria-pressed", "false");
    await eye.click();
    await expect(eye).toHaveAttribute("aria-pressed", "true");
    await expect(app.locator(".event.tool_result")).toHaveCount(1);
    await eye.click();
    await expect(app.locator(".event.tool_result")).toHaveCount(0);
    await app.locator(".event.assistant .summary").last().click();
    await expect(app.locator(".turn-work .turn-step")).toHaveCount(1);
    await expect(eye).toHaveAttribute("aria-pressed", "false");
  });

  test("beim nächsten Befehl folgt nur die neueste Ausführung live", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "ZWEI_LIVE_BEFEHLE" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const heads = app.locator(".turn-step-head").filter({ hasText: "Führt aus" });
    await expect(heads.first()).toHaveAttribute("aria-expanded", "true");
    await expect(heads).toHaveCount(2);
    await expect(heads.first()).toHaveAttribute("aria-expanded", "false");
    await expect(heads.last()).toHaveAttribute("aria-expanded", "true");
    await expect(app.locator(".turn-step-io")).toHaveCount(1);
    await heads.first().click();
    await expect(heads.last()).toHaveAttribute("aria-expanded", "false");
    await expect(heads.first()).toHaveAttribute("aria-expanded", "true");
  });

  test("die Arbeit eines fertigen Zugs ist gefaltet, Schritte klappen auf und zeigen die Ausgabe @tablet @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Lies die README" });
    await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");

    const work = app.locator(".turn-work");
    await expect(work).toHaveCount(1);
    await expect(work).not.toHaveClass(/open/);
    await expect(work.locator(".turn-summary")).toContainText("1 Schritt · 1 gelesen");
    // Die Antwort steht offen unter der Arbeit.
    await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Lies die README/)).toBeVisible();

    await work.locator(".turn-summary").click();
    const step = work.locator(".turn-step");
    await expect(step).toHaveCount(1);
    await expect(step.locator(".turn-step-verb")).toHaveText("Liest");
    await expect(step.locator(".turn-step-target")).toHaveText("README.md");
    await step.locator(".turn-step-head").click();
    await expect(step.locator(".turn-step-io")).toContainText("Ausgabe");
    await expect(step.locator(".turn-step-io")).toContainText("# Alpha");

    // Auf/zu ist Gerätezustand und übersteht das Neuladen.
    await app.reload();
    await sessionTab(app, "Chat");
    await expect(app.locator(".turn-work")).toHaveClass(/open/);
  });

  test("der Chat verankert den Tag — Uhrzeit allein reicht nicht @mobile", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Datum im Chat" });
    await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    // Ein Tages-Anker fuer einen tagesfrischen Verlauf — nicht an jeder Zeile.
    const tag = app.locator('[data-testid="day-sep"]');
    await expect(tag).toHaveCount(1);
    await expect(tag).toHaveText("Heute");
    // Die Uhrzeit bleibt daneben stehen: der Tag ergaenzt sie, er ersetzt sie nicht.
    await expect(app.locator(".tail-scroll").first()).toContainText(/\d{2}:\d{2}:\d{2}/);
    // Und der Anker ist lesbar, nicht nur farbig: eigene Zeile mit Text.
    await expect(tag.locator("span")).toBeVisible();
  });

  test("Statuszeile nur mit Gemessenem; das Unbekannte steht im Bericht @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Statuszeile" });
    await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const live = app.locator(".session-live, .tile").first();
    await expect(live.locator(".status-line .run-tokens")).toContainText("Tokens");
    // Die Attrappe meldet weder Kontextfenster noch Kontingent: in der Zeile schweigt beides.
    await expect(live.locator(".status-line")).not.toContainText("unbekannt");
    await expect(live.locator(".status-line .run-quota")).toHaveCount(0);
    await sessionTab(live, "Bericht");
    await expect(live.locator(".kv-list").first()).toContainText("Kontingent");
  });

  test("sechs Reiter: Chat, Änderungen, Git, Suche, Befehle und „Mehr“ — der Rest liegt unter „Mehr“ @tablet @desktop", async ({ app, hub }) => {
    // Mit einer geänderten Datei — seit EPIC-P119 T119.1 steht „Änderungen“ auch ohne im Reiter (kleinkram.spec.ts).
    const id = await hub.createSession({ adapter: "opencode", prompt: "Reiter: Lege eine DATEI an" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const bar = app.locator(".subtabs-wrap").first();
    await expect(bar.getByRole("button")).toHaveCount(6);
    await sessionTab(app, "Änderungen");
    await expect(app.locator(".changes-report .kv-list").first()).toContainText("Dauer");

    await bar.locator('[aria-haspopup="menu"]').click();
    const menu = bar.getByRole("menu", { name: "Weitere Ansichten" });
    // „Datei“, „Git“ und „Suche“ sind keine Menüpunkte mehr (EPIC-P119 T119.1); „Browser“ folgt dem Befehl (T119.6).
    await expect(menu.getByRole("menuitem")).toHaveText(["Bericht", "Graph", "GitLab", "Geräte"]);
    await expect(menu.getByRole("menuitem", { name: "Browser", exact: true })).toHaveCount(0);
    await menu.getByRole("menuitem", { name: "Graph" }).click();
    await expect(menu).toHaveCount(0);
    await expect(bar.locator('[aria-haspopup="menu"]')).toHaveText("Graph");
    await expect(app.locator(".graph-pane")).toBeVisible();
  });

  test("das Antwortfeld ist einzeilig, bis jemand hineintippt", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kompakt" });
    await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const composer = app.locator(".composer").first();
    const show = app.getByRole("button", { name: "Steuerung einblenden" });
    if (await show.isVisible()) await show.click();
    await expect(composer).toHaveClass(/compact/);
    await expect(composer.getByRole("button", { name: "Verbessern" })).toBeHidden();

    await composer.getByPlaceholder("Antworten…").click();
    await expect(composer).not.toHaveClass(/compact/);
    await expect(composer.getByRole("button", { name: "Verbessern" })).toBeVisible();
    // Mit Text bleibt es offen, auch ohne Fokus.
    await composer.getByPlaceholder("Antworten…").fill("Entwurf");
    await app.locator(".session-title, .tail-scroll").first().click();
    await expect(composer).not.toHaveClass(/compact/);
  });
});

test("Letzter Zug zeigt Leseschritte gemeinsam mit der neuesten Ausführung @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "DENKPFAD" });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await app.getByRole("button", { name: "Letzten Zug aufklappen" }).click();
  const work = app.locator(".turn-work");
  await expect(work.locator(".turn-step-io")).toHaveCount(2);
  await expect(work.locator(".turn-step-io").first()).toContainText("# Alpha");
  await expect(work.locator(".turn-step-io").last()).toContainText("fertig");
  await work.locator(".turn-step-head").first().click();
  await expect(work.locator(".turn-step-io")).toHaveCount(1);
  await expect(work.locator(".turn-step-io")).toContainText("fertig");
  await app.getByRole("button", { name: "Letzten Zug einklappen" }).click();
  await expect(work.locator(".turn-step-io")).toHaveCount(0);
});
