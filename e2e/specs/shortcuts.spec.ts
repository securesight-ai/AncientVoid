import type { Locator } from "@playwright/test";
import { installSpeechRecognition } from "../support/speech.ts";
import { test, expect } from "../support/fixtures.ts";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/** EPIC-P51: keyboard shortcuts exercise real UI focus and actions.
 * Speech uses a controlled browser recognizer; local audio conversion is covered
 * separately by voice-local.spec.ts. */
test.describe("Esc schließt Overlays und gibt den Fokus zurück (EPIC-P51 T51.6)", () => {
  test("Befehlsleiste: Esc schließt, Fokus zurück auf den Auslöser", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.locator(".command-open").click(); // „Suchen“
    await expect(app.locator(".command-sheet")).toBeVisible();
    await expect(app.locator(".command-sheet input")).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(app.locator(".command-sheet")).toHaveCount(0);
    // toBeFocused pollt: der Fokus-Rückgabe-Cleanup läuft erst mit dem nächsten Effekt-Flush (preact).
    await expect(app.locator(".command-open")).toBeFocused();
  });

  test("Skill-/Agenten-Auswahl: Esc schließt, Fokus zurück auf den Chip", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/neu`);
    await app.getByLabel("Adapter").selectOption("claude");
    const chip = app.locator("button.skill-chip").first();
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(app.locator(".ui-sheet")).toBeVisible();
    // Fokus-Rein-Behauptung wartet zugleich, bis der Registry-Effekt gespült ist (preact).
    await expect(app.locator(".ui-sheet .ui-button").first()).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(app.locator(".ui-sheet")).toHaveCount(0);
    await expect(app.locator("button.skill-chip").first()).toBeFocused();
  });

  test("Benachrichtigungs-Panel: Esc schließt, Fokus zurück auf die Glocke", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.getByRole("button", { name: /Benachrichtigungen/ }).click();
    await expect(app.locator(".notif-panel")).toBeVisible();
    await expect(app.locator(".notif-panel-head").getByRole("button", { name: "Meldung schließen", exact: true })).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(app.locator(".notif-panel")).toHaveCount(0);
    await expect(app.locator(".notif-bell")).toBeFocused();
  });
});

test.describe("Sprachdiktat stoppen (EPIC-P51 T51.6, BUG-0177)", () => {
  test.beforeEach(async ({ page }) => installSpeechRecognition(page));
  test("Esc stoppt das Diktat und behält den gehörten Text", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const fab = app.locator('[data-testid=nyx-fab]');
    await expect(fab).toBeVisible();
    await app.getByPlaceholder("Antworten…").click();
    await fab.click();
    await expect(fab).toHaveAttribute("aria-pressed", "true");
    await expect(app.getByTestId("nyx-fab-words")).toHaveText("stopp");
    await app.keyboard.press("Escape");
    await expect(fab).toHaveAttribute("aria-pressed", "false");
    await expect(app.getByPlaceholder("Antworten…")).toHaveValue("stopp");
    await expect(app.getByTestId("nyx-fab-toast")).toContainText("Diktat");
  });

  test("Alt+N startet das Diktat ohne Klick auf den FAB und stoppt es wieder", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const fab = app.locator('[data-testid=nyx-fab]');
    await expect(fab).toBeVisible();
    await app.getByPlaceholder("Antworten…").click();
    await app.keyboard.press("Alt+KeyN");
    await expect(fab).toHaveAttribute("aria-pressed", "true");
    await expect(app.getByTestId("nyx-fab-words")).toHaveText("stopp");
    await app.keyboard.press("Alt+KeyN");
    await expect(fab).toHaveAttribute("aria-pressed", "false");
    await expect(app.getByPlaceholder("Antworten…")).toHaveValue("stopp");
  });
});

test.describe("Globale View-Wechsel-Kürzel (EPIC-P51 T51.6)", () => {
  test("Alt+Pos1 springt zur Übersicht, Alt+←/→ laufen die Historie entlang", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/`);
    await app.locator(".session-card .session-open").first().click();
    await expect(app.locator(".session-topbar, [data-tile='1'] .session-top-title")).toBeVisible();
    await app.keyboard.press("Alt+Home");
    await expect(app).toHaveURL(/#\/$/);
    await expect(app.locator(".session-card").first()).toBeVisible();
    await app.keyboard.press("Alt+ArrowLeft");
    await expect(app).toHaveURL(new RegExp(`#/sessions/${id}`));
    await app.keyboard.press("Alt+ArrowRight");
    await expect(app).toHaveURL(/#\/$/);
  });
});

test.describe("?-Kürzelübersicht (EPIC-P51 T51.7, aus T43.6 gezogen)", () => {
  test("? zeigt die Übersicht aus der Registry; Esc schließt", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.keyboard.press("Shift+Slash");
    const sheet = app.locator(".cheatsheet");
    await expect(sheet).toBeVisible();
    await expect(app.locator(".cheatsheet-key").filter({ hasText: "Strg+K" })).toBeVisible();
    await expect(app.locator(".cheatsheet-key").filter({ hasText: /^Alt\+1–4$/ })).toBeVisible();
    await expect(app.locator(".cheatsheet-key").filter({ hasText: /^Alt\+N$/ })).toBeVisible();
    await expect(app.locator(".cheatsheet-key").filter({ hasText: "Strg+Enter" })).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("? wirkt nicht im Eingabefeld (kein Öffnen beim Tippen)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByPlaceholder("Antworten…").fill("Frage? Ja");
    await expect(app.locator(".cheatsheet")).toHaveCount(0);
    await expect(app.getByPlaceholder("Antworten…")).toHaveValue("Frage? Ja");
  });

  test("BUG-0303: Esc lässt das Benachrichtigungs-Panel unter der Kürzel-Übersicht offen", async ({ app }) => {
    await app.getByRole("button", { name: /Benachrichtigungen/ }).click();
    const notifications = app.getByRole("dialog", { name: "Benachrichtigungen" });
    await expect(notifications.getByRole("button", { name: "Meldung schließen", exact: true })).toBeFocused();
    await app.keyboard.press("Shift+Slash");
    const sheet = app.getByRole("dialog", { name: "Kürzel-Übersicht" });
    await expect(sheet).toBeVisible();

    await app.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(notifications).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(notifications).toHaveCount(0);
  });

  test("BUG-0304: die Schließen-Taste sitzt rechts oben in der Ecke des Blatts, getrennt vom Titel @tablet @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "dummy", prompt: "Kürzel" });
    await app.keyboard.press("Shift+Slash");
    const sheet = app.locator(".cheatsheet");
    const close = sheet.getByRole("button", { name: "Kürzel-Übersicht schließen" });
    const title = sheet.getByText("Tastatur-Kürzel", { exact: true });
    await expect(close).toBeVisible();
    await expect(title).toBeVisible();
    // Die Öffnungs-Animation (EPIC-P86) verschiebt das Blatt kurz — erst am Ende messen.
    await settled(sheet);
    const [s, c, t] = (await Promise.all([sheet.boundingBox(), close.boundingBox(), title.boundingBox()])) as [DOMBox, DOMBox, DOMBox];
    // Rechts oben in der Ecke: die Taste endet am Innenrand des Blatts (Abstand = Blatt-Padding).
    // Vorher: die Kopfzeile war ein Block ohne Regel, die Taste klebte am Titel.
    expect(s.x + s.width - (c.x + c.width), `Abstand der Taste zum rechten Blattrand: ${JSON.stringify({ s, c })}`).toBeLessThanOrEqual(24);
    expect(c.x - (t.x + t.width), "Titel und Taste haben Abstand").toBeGreaterThanOrEqual(8);
    expect(Math.abs(t.y + t.height / 2 - (c.y + c.height / 2)), "Titel und Taste in einer Zeile").toBeLessThanOrEqual(4);
  });
});

type DOMBox = { x: number; y: number; width: number; height: number };

/** Wartet, bis die Öffnungs-Animation (EPIC-P86) des Elements beendet ist — kein Sleep. */
async function settled(el: Locator): Promise<void> {
  await el.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
}

test.describe("Shortcut-Hinweis-Pill und Setting (EPIC-P51 T51.8)", () => {
  test("Klick auf eine Aktion mit Kürzel zeigt die Pill kurz, dann verschwindet sie @desktop", async ({ app, hub }, info) => {
    test.skip(info.project.name === "mobile", "ohne Tastatur nennt der Hinweis keine Taste");
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.locator(".command-open").click(); // „Suchen“ → Strg+K
    const pill = app.locator('[data-testid=shortcut-hint]');
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText("Suchen und BefehleStrg+K");
    await app.keyboard.press("Escape"); // CommandBar schließen
    await expect(pill).toBeHidden({ timeout: 6000 });
    for (let click = 2; click <= 3; click++) {
      await app.locator(".command-open").click();
      await expect(app.locator(".command-sheet input")).toBeFocused();
      await expect(pill).toHaveCount(0);
      await app.keyboard.press("Escape");
    }
    await app.keyboard.press("Control+k");
    await expect(app.locator(".command-sheet input")).toBeFocused();
    await app.keyboard.press("Escape");
    await app.locator(".command-open").click();
    await expect(pill).toHaveCount(0);
  });

  test("Klick ohne Kürzel bleibt still", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.getByRole("button", { name: /Benachrichtigungen/ }).click(); // die Glocke hat kein Kürzel
    await app.waitForTimeout(350);
    await expect(app.locator('[data-testid=shortcut-hint]')).toHaveCount(0);
  });

  test("Setting aus: keine Pill, nichts blockiert", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.evaluate(() => localStorage.setItem("ancientvoid.shortcutHints", "0"));
    await app.reload();
    await app.locator(".command-open").click();
    await app.waitForTimeout(350);
    await expect(app.locator('[data-testid=shortcut-hint]')).toHaveCount(0);
    await app.keyboard.press("Escape");
    await expect(app.locator(".command-sheet")).toHaveCount(0);
  });

  test("Setting-Schalter in „Tastatur und Sprache“ schaltbar (role=switch)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.goto(`${hub.origin}/#/einstellungen`);
    const sw = app.getByRole("switch", { name: "Kürzel lernen" });
    await expect(sw).toBeVisible();
    await sw.click();
    await expect(sw).not.toBeChecked();
    expect(await app.evaluate(() => localStorage.getItem("ancientvoid.shortcutHints"))).toBe("0");
    await sw.click();
    await expect(sw).toBeChecked();
    expect(await app.evaluate(() => localStorage.getItem("ancientvoid.shortcutHints"))).toBe(null);
  });

  test("Pill blockiert nichts: pointer-events none (Premortem 4) @desktop", async ({ app, hub }, info) => {
    test.skip(info.project.name === "mobile", "ohne Tastatur nennt der Hinweis keine Taste");
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.locator(".command-open").click(); // „Suchen“ erzeugt die Pill
    const pe = await app.locator('[data-testid=shortcut-hint]').evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pe).toBe("none");
    // Fokus-Rein-Behauptung wartet den Effekt-Flush mit, bevor Esc die Leiste
    // schließt (gleiche Lektion wie SkillPicker-Test: Registry-Registrierung
    // hängt im selben Flush wie der Fokus).
    await expect(app.locator(".command-sheet input")).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(app.locator(".command-sheet")).toHaveCount(0);
  });
});

test.describe("Roving-Pfeil-Navigation (EPIC-P51 T51.6)", () => {
  test("Dock: Pfeiltasten bewegen den Fokus von Eintrag zu Eintrag", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await app.locator(".dock .dock-item").first().evaluate((el) => (el as HTMLElement).focus());
    await expect(app.locator(".dock .dock-item").first()).toBeFocused();
    await app.keyboard.press("ArrowRight");
    await expect(app.locator(".dock .dock-item").nth(1)).toBeFocused();
    await app.keyboard.press("ArrowLeft");
    await expect(app.locator(".dock .dock-item").first()).toBeFocused();
  });

  test("Session-Liste: ↑/↓ springen zwischen Karten", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Erste" });
    await hub.createSession({ adapter: "opencode", prompt: "Zweite" });
    const cards = app.locator(".session-card");
    await expect(cards.nth(1)).toBeVisible();
    await cards.nth(0).evaluate((el) => (el as HTMLElement).focus());
    await cards.nth(0).waitFor();
    await app.keyboard.press("ArrowDown");
    await expect(cards.nth(1)).toBeFocused();
    await app.keyboard.press("ArrowUp");
    await expect(cards.nth(0)).toBeFocused();
  });

  test("Vault-Liste: ↑/↓ springen zwischen Notizen", async ({ app, hub }) => {
    const vaultDir = join(hub.projectsDir, "notizen-vault");
    mkdirSync(vaultDir, { recursive: true });
    await app.goto(`${hub.origin}/#/notizen`);
    await app.getByRole("button", { name: "📁 projects" }).click();
    await app.getByRole("button", { name: "📁 notizen-vault" }).click();
    await app.locator('[data-testid=vault-choose]').click();
    await app.getByRole("button", { name: "Neue Notiz" }).click();
    await app.getByLabel("Neue Notiz").fill("Alpha");
    await app.getByRole("button", { name: "Anlegen" }).click();
    await app.getByTestId("vault-back").click();
    await expect(app.locator(".vault-row").filter({ hasText: "Alpha.md" })).toBeVisible();
    await app.getByRole("button", { name: "Neue Notiz" }).click();
    await app.getByLabel("Neue Notiz").fill("Beta");
    await app.getByRole("button", { name: "Anlegen" }).click();
    const rows = app.locator(".vault-row");
    await app.getByTestId("vault-back").click();
    await expect(rows).toHaveCount(2);
    await rows.nth(0).focus();
    await app.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await app.keyboard.press("ArrowUp");
    await expect(rows.nth(0)).toBeFocused();
  });
});
