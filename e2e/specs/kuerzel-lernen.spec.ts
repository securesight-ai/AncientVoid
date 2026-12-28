import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import { installSpeechRecognition } from "../support/speech.ts";

/** EPIC-P128 T128.10 bis T128.14: Kürzel lernen, ohne Maus antworten, Befehl sprechen. */
const pill = (app: Page) => app.getByTestId("shortcut-hint");
const focusedTile = (app: Page) => app.evaluate(() => document.activeElement?.closest("[data-tile]")?.getAttribute("data-tile") ?? null);
const setSpeech = (app: Page, text: string) => app.evaluate((s) => { (globalThis as unknown as { __speech: string }).__speech = s; }, text);

test.describe("Kürzel am PC", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hubOptions: { terminals: [{ id: "hub", label: "Hub-Host", local: true }] } });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "Tastatur und breites Layout");
    await installSpeechRecognition(page);
  });

  test("AC-P128-9: der Hinweis nennt Aktion, Taste und Satz, verdeckt nichts und ist nach 4 s weg @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
    // Ab Werk steht an keinem Knopf eine Taste.
    expect(await app.evaluate(() => document.documentElement.hasAttribute("data-keys"))).toBe(false);
    const nav = app.getByRole("navigation", { name: "Sidebar", exact: true });
    await nav.getByRole("button", { name: "Sessions" }).click();
    await expect(pill(app)).toHaveText("Sessions öffnenAlt+Soder „zeig alle Sessions“");
    const seen = await pill(app).evaluate((el) => {
      const box = el.getBoundingClientRect();
      el.style.visibility = "hidden";
      const covers = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2).some((x) => x.closest("button, a, input, textarea"));
      el.style.visibility = "";
      return { covers, events: getComputedStyle(el).pointerEvents, bottom: innerHeight - box.bottom, middle: Math.abs(box.left + box.width / 2 - innerWidth / 2) };
    });
    expect(seen).toMatchObject({ covers: false, events: "none" });
    expect(seen.bottom).toBeGreaterThanOrEqual(0);
    expect(seen.middle).toBeLessThan(4);
    await expect(pill(app)).toHaveCount(0, { timeout: 4_000 });
  });

  test("AC-P128-8: saß die Taste und wird dreimal geklickt, kommt genau ein Hinweis, auch nach Neuladen @desktop", async ({ app }) => {
    await app.evaluate(() => localStorage.setItem("ancientvoid.shortcutLearning.v1", JSON.stringify({ actions: { "command.toggle": { uses: 3, days: 2, day: "2026-12-01", clicks: 0, total: 0, due: false } }, shown: [] })));
    const press = async () => {
      await app.locator(".command-open").click();
      await app.waitForTimeout(400);
      const shown = await pill(app).count();
      await app.keyboard.press("Escape");
      return shown;
    };
    expect(await press()).toBe(0);
    expect(await press()).toBe(0);
    await app.reload();
    expect(await press()).toBe(1);
    expect(await press()).toBe(0);
  });

  test("Kürzel an Knöpfen: aus, beim Halten von Alt, immer @desktop", async ({ app, hub }) => {
    const shown = () => app.locator('[data-shortcut="sessions.open"]').first().evaluate((el) => getComputedStyle(el, "::after").content);
    expect(await shown()).toBe("none");
    await app.goto(`${hub.origin}/#/einstellungen`);
    const group = app.getByTestId("settings-keys");
    const pick = (name: string) => group.getByRole("radio", { name }).or(group.getByRole("button", { name, exact: true })).first().click();
    await pick("Immer");
    expect(await shown()).toBe('"Alt+S"');
    await app.reload();
    expect(await shown()).toBe('"Alt+S"');
    await pick("Alt halten");
    expect(await shown()).toBe("none");
    await app.keyboard.down("Alt");
    await expect.poll(shown).toBe('"Alt+S"');
    await app.keyboard.up("Alt");
    expect(await shown()).toBe("none");
    // Eine Kombination ist kein Halten.
    await app.keyboard.press("Alt+KeyG");
    expect(await shown()).toBe("none");
  });

  test("AC-P128-12: eine Frage in einer anderen Session mit drei Tasten beantwortet, ohne Maus @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
    await app.locator(".split-list .session-card").filter({ hasText: "Rotor" }).locator(".session-open").click();
    const id = await hub.createSession({ adapter: "claude", prompt: "Logo FRAGE" });
    await expect(app.locator(".approval-banner, .approval-link, [data-status=waiting_approval]").first()).toBeVisible();
    await app.keyboard.press("Alt+KeyJ");
    const first = app.locator(".question-form .choice").first();
    await expect(first).toBeFocused();
    await app.keyboard.press("2");
    await expect(app.locator(".question-form .approval-actions button").first()).toBeFocused();
    await app.keyboard.press("Enter");
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status !== "waiting_approval", "beantwortet");
    await expect(app.locator(".question-form")).toHaveCount(0);
    await expect(app.locator("[data-status=waiting_approval]")).toHaveCount(0);
    await app.keyboard.press("Alt+KeyJ");
    await expect(pill(app)).toHaveText("Keine offene Frage");
  });

  test("AC-P128-12: bei einer Freigabe steht der Fokus auf der Karte, nie auf „Erlauben“ @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "waiting_approval", "wartet");
    await expect(app.locator("[data-status=waiting_approval]").first()).toBeVisible();
    await app.keyboard.press("Alt+KeyJ");
    await expect(app.locator(".tile .approval-card")).toBeFocused();
    await app.keyboard.press("Enter");
    await app.waitForTimeout(300);
    expect((await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status).toBe("waiting_approval");
  });

  test("AC-P128-10: im Textfeld geht nichts verloren, Alt+A und Alt+1–2 führen ins richtige Fenster @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
    await app.locator(".split-list .session-card .session-open").first().click();
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await app.keyboard.press("Alt+Digit1");
    await app.keyboard.press("Alt+KeyA");
    const field = app.locator('[data-tile="1"] .composer textarea');
    await expect(field).toBeFocused();
    await app.keyboard.type("sag s j a");
    await app.keyboard.press("Alt+KeyG");
    await expect(app.locator(".split")).toHaveClass(/list-collapsed/);
    await app.keyboard.press("Alt+KeyG");
    await app.keyboard.press("Alt+KeyS");
    await expect(app.getByRole("dialog", { name: "Sessions" })).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(field).toHaveValue("sag s j a");
    expect(await focusedTile(app)).toBe("1");
    await app.keyboard.press("Alt+KeyO");
    await expect(app).toHaveURL(/#\/notizen/);
    await app.keyboard.press("Alt+KeyT");
    await expect(app).toHaveURL(/#\/terminal/);
    await app.keyboard.press("Alt+Shift+KeyN");
    await expect(app).toHaveURL(/#\/neu/);
  });

  test("AC-P128-10: im Terminal gehören Alt+S und Alt+1–4 der App, jede andere Alt-Taste der Shell @desktop", async ({ app, hub }) => {
    test.setTimeout(60_000);
    await app.goto(`${hub.origin}/#/terminal`);
    const sent: string[] = [];
    app.on("websocket", (ws) => ws.on("framesent", (f) => sent.push(String(f.payload))));
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.locator(".xterm-helper-textarea").focus();
    const toShell = async (key: string) => {
      const before = sent.length;
      await app.keyboard.press(key);
      await app.waitForTimeout(150);
      return sent.slice(before).some((f) => f.includes("\u001b") || f.includes("\\u001b"));
    };
    for (const key of ["Alt+KeyB", "Alt+KeyA", "Alt+KeyJ", "Alt+KeyT", "Alt+KeyO", "Alt+KeyG", "Alt+KeyL"]) {
      expect(await toShell(key), key).toBe(true);
      await expect(app).toHaveURL(/#\/terminal/);
    }
    await expect(app.locator(".command-sheet")).toHaveCount(0);
    expect(await toShell("Alt+Digit1")).toBe(false);
    await app.locator(".xterm-helper-textarea").focus();
    expect(await toShell("Alt+KeyS")).toBe(false);
    await expect(app.getByRole("dialog", { name: "Sessions" })).toBeVisible();
  });

  test("AC-P128-11: gesprochen läuft Lesendes sofort, Schreibendes erst nach Enter, eine Freigabe nie @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Bitte WERKZEUG" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "waiting_approval", "wartet");
    await setSpeech(app, "Zeig alle Sessions");
    await app.keyboard.press("Alt+KeyB");
    const modal = app.getByRole("dialog", { name: "Sessions" });
    await expect(modal).toBeVisible();
    await expect(app.locator(".command-sheet")).toHaveCount(0);
    // Was per Stimme lief, zählt als gelernt.
    expect(await app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.shortcutLearning.v1") ?? "{}").actions["sessions.open"]?.uses)).toBe(1);
    await app.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);

    await setSpeech(app, "Starte opencode in alpha: Lies die README");
    await app.keyboard.press("Alt+KeyB");
    const run = app.getByRole("button", { name: "Ausführen" });
    await expect(run).toBeFocused();
    expect(await hub.sessions()).toHaveLength(1);
    await app.keyboard.press("Enter");
    await expect.poll(async () => (await hub.sessions()).length).toBe(2);
    await expect(app.locator(".command-result.ok")).toBeVisible();
    await app.keyboard.press("Escape");

    await setSpeech(app, "Gib die Freigabe frei");
    await app.keyboard.press("Alt+KeyB");
    await expect(app.locator(".command-refusal")).toContainText("selbst auf der Karte");
    expect((await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status).toBe("waiting_approval");
  });

  test("gesprochen: Fenster, Layout, Liste, Antwortfeld, nächste Frage @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "claude", prompt: "Logo FRAGE" });
    await expect(app.locator("[data-status=waiting_approval]").first()).toBeVisible();
    const speak = async (text: string) => {
      await setSpeech(app, text);
      await app.keyboard.press("Alt+KeyB");
    };
    await speak("nächste Frage");
    await expect(app.locator(".question-form .choice").first()).toBeFocused();
    await expect(app.locator(".command-sheet")).toHaveCount(0);
    await speak("nächstes Layout");
    await expect(app.locator(".tile")).toHaveCount(2);
    await speak("Fenster zwei");
    await expect(app.locator('.tile.focused[data-tile="2"]')).toBeVisible();
    await speak("Liste ausblenden");
    await expect(app.locator(".split")).toHaveClass(/list-collapsed/);
  });

  test("Übungsblatt: Vorschläge, Lernstand und Suche @desktop", async ({ app }) => {
    await app.keyboard.press("Alt+KeyL");
    await app.keyboard.press("Shift+Slash");
    const sheet = app.locator(".cheatsheet");
    await expect(sheet.getByTestId("cheatsheet-next")).toContainText("Alt+S");
    await expect(sheet.getByRole("searchbox")).toBeFocused();
    await app.keyboard.press("Shift+Slash");
    await expect(sheet).toHaveCount(0);
    await app.keyboard.press("Shift+Slash");
    await expect(sheet.getByText("übt", { exact: true }).first()).toBeVisible();
    await sheet.getByRole("searchbox").fill("notiz");
    await expect(sheet.locator(".cheatsheet-key").filter({ hasText: "Alt+O" })).toBeVisible();
    await expect(sheet.locator(".cheatsheet-key").filter({ hasText: "Strg+K" })).toHaveCount(0);
    await sheet.getByRole("searchbox").fill("gibtsnicht");
    await expect(sheet.getByText("Kein Kürzel gefunden")).toBeVisible();
  });
});

test("AC-P128-9: am Touchgerät nennt der Hinweis nur den Satz, nie eine Taste", async ({ page, app, hub }, info) => {
  test.skip(info.project.name !== "mobile", "Touch");
  await installSpeechRecognition(page);
  await hub.createSession({ adapter: "dummy", prompt: "Rotor" });
  await app.reload();
  await app.locator(".dock").getByRole("button", { name: "Terminal", exact: true }).click();
  await expect(pill(app)).toHaveText("Terminal öffnensag „öffne Terminal“");
  await expect(pill(app).locator("kbd")).toHaveCount(0);
  const box = (await pill(app).boundingBox())!;
  const dock = (await app.locator(".dock").boundingBox())!;
  expect(box.y + box.height, "über dem Dock").toBeLessThanOrEqual(dock.y);
  await app.goto(`${hub.origin}/#/einstellungen`);
  await expect(app.getByTestId("settings-keys")).toBeVisible();
  await expect(app.getByRole("switch", { name: "Kürzel lernen" })).toBeChecked();
  await expect(app.getByText("Kürzel an Knöpfen")).toHaveCount(0);
});
