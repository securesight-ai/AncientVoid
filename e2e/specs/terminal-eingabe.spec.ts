import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/**
 * EPIC-P128 T128.4/T128.5: Tasten bei offener Bildschirmtastatur, bestätigtes Kopieren,
 * Verlauf als Text und mehrzeiliges Einfügen (AC-P128-3, AC-P128-4).
 */
test.use({ hubOptions: { terminalAutodetect: false, terminals: [{ id: "hub", label: "Hub-Host", local: true, shell: "bash" }] } });
test.setTimeout(60_000);

const screenOf = (page: Page) => page.getByTestId("terminal-xterm");

async function connect(page: Page): Promise<void> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => { location.hash = "#/terminal"; });
  await page.getByRole("button", { name: "Verbinden" }).click();
  await expect(page.locator(".terminal-state")).toHaveText("verbunden", { timeout: 15_000 });
  await screenOf(page).click();
  await run(page, "echo bereit-$((40+2))", "bereit-42");
}

async function run(page: Page, command: string, expected: string): Promise<void> {
  await page.keyboard.type(`${command}\n`);
  await expect(screenOf(page)).toContainText(expected, { timeout: 15_000 });
}

/** Legt Text in die Zwischenablage und fügt ihn mit der Tastatur ein. */
async function pasteText(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press("Control+v");
}

test("Handy: fünfmal Tastatur auf und zu, alle Tasten bleiben 44 × 44 px und treffbar", async ({ app }, info) => {
  test.skip(info.project.name !== "mobile", "Tastenleiste gibt es nur bei Touch");
  await app.setViewportSize({ width: 360, height: 800 });
  await connect(app);
  await screenOf(app).evaluate((el) => { (el.querySelector(".xterm") as HTMLElement).dataset.instanz = "eins"; });
  await app.keyboard.type("echo ent");
  for (let i = 0; i < 5; i++) {
    for (const height of [420, 800]) {
      await app.setViewportSize({ width: 360, height });
      await expect(app.locator(".dock")).toBeVisible({ visible: height === 800 });
      await expect.poll(() => app.evaluate(() => {
        const bad: string[] = [];
        for (const key of document.querySelectorAll<HTMLElement>(".terminal-key")) {
          const r = key.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || hit !== key) bad.push(`${key.textContent} ${r.width}x${r.height}`);
        }
        return { keys: document.querySelectorAll(".terminal-key").length, bad };
      })).toEqual({ keys: 16, bad: [] });
      if (height === 420) expect(await app.locator(".xterm-rows > div").count()).toBeGreaterThanOrEqual(6);
      expect(await app.evaluate(() => document.activeElement?.className)).toContain("xterm-helper-textarea");
    }
  }
  await expect(app.locator('.xterm[data-instanz="eins"]')).toHaveCount(1);
  await run(app, "wurf-$((40+2))", "entwurf-42");
});

test("mehrere Zeilen erst nach Bestätigung, ausgeführt erst mit Enter @desktop", async ({ app }) => {
  await connect(app);
  await pasteText(app, "echo eins-$((40+2))\necho zwei-$((40+2))\n");
  const dialog = app.getByTestId("terminal-paste");
  await expect(dialog).toContainText("Ziel: Hub-Host · 2 Zeilen");
  await expect(screenOf(app)).not.toContainText("eins-");
  await dialog.getByRole("textbox").fill("echo drei-$((40+2))\necho vier-$((40+2))");
  await dialog.getByRole("button", { name: "Einfügen" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(screenOf(app)).toContainText("echo vier-");
  await expect(screenOf(app)).not.toContainText("drei-42");
  await screenOf(app).click();
  await app.keyboard.press("Enter");
  await expect(screenOf(app)).toContainText("vier-42");
});

test("ohne Einfügeklammer geht nur eine Zeile hinaus @desktop", async ({ app }) => {
  await connect(app);
  await app.keyboard.type("cat\n");
  await run(app, "laeuft", "laeuft");
  await pasteText(app, "alpha\nbeta");
  const dialog = app.getByTestId("terminal-paste");
  await expect(dialog.getByRole("alert")).toContainText("jede sofort ausführen");
  await expect(dialog.getByRole("button", { name: "Einfügen" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("gamma");
  await dialog.getByRole("button", { name: "Einfügen" }).click();
  await expect(screenOf(app)).toContainText("gamma");
  await expect(screenOf(app)).not.toContainText("alpha");
});

test("Verbindung weg: Entwurf bleibt, nichts geht an die Shell @desktop", async ({ app }) => {
  await connect(app);
  const sent: string[] = [];
  app.on("websocket", (socket) => socket.on("framesent", ({ payload }) => sent.push(String(payload))));
  await pasteText(app, "echo eins\necho zwei");
  const dialog = app.getByTestId("terminal-paste");
  await expect(dialog).toBeVisible();
  await screenOf(app).evaluate(() => (document.querySelector(".terminal-toolbar button") as HTMLButtonElement).click());
  await expect(dialog.getByRole("alert")).toContainText("gesendet wurde nichts");
  await expect(dialog.getByRole("button", { name: "Einfügen" })).toBeDisabled();
  await app.evaluate(() => (document.querySelector(".terminal-toolbar button") as HTMLButtonElement).click());
  await expect(dialog.getByRole("alert")).toContainText("Verbindung hat gewechselt", { timeout: 15_000 });
  await expect(dialog.getByRole("textbox")).toHaveValue("echo eins\necho zwei");
  expect(sent.filter((frame) => frame.includes("echo eins"))).toEqual([]);
  await dialog.getByRole("button", { name: "Für Hub-Host übernehmen" }).click();
  await expect(dialog.getByRole("button", { name: "Einfügen" })).toBeVisible();
});

test("Ausgabe als Text, Kopiert nur bei Erfolg @desktop", async ({ app }) => {
  await connect(app);
  const long = "x".repeat(300);
  await run(app, `echo lang-$((40+2))-${long}`, "lang-42");
  await app.getByRole("button", { name: "Als Text" }).click();
  const sheet = app.getByTestId("terminal-text");
  await expect(sheet.locator("pre")).toContainText(`lang-42-${long}`);
  await sheet.getByRole("button", { name: "Alles kopieren" }).click();
  await expect(sheet.getByRole("button", { name: "Kopiert" })).toBeVisible();
  expect(await app.evaluate(() => navigator.clipboard.readText())).toContain(`lang-42-${long}`);
  await expect(sheet.getByRole("button", { name: "Alles kopieren" })).toBeVisible();
  await app.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("nein", "NotAllowedError"));
    document.execCommand = () => false;
  });
  await sheet.getByRole("button", { name: "Alles kopieren" }).click();
  await expect(app.locator(".terminal-page .ui-error")).toContainText("Nicht kopiert");
  await expect(app.getByRole("button", { name: "Kopiert" })).toHaveCount(0);
});

test("Ort steht in der Leiste, Dateien öffnen neben dem Terminal @desktop", async ({ app, hub }, info) => {
  await connect(app);
  // Der nächste Prompt darf den Ort überschreiben, darum hält `cat` ihn fest.
  await run(app, "printf '\\033]7;file://kiste/tmp/ablage\\007'; echo ort-$((40+2)); cat", "ort-42");
  await expect(app.getByTestId("terminal-place")).toHaveText("kiste:/tmp/ablage");
  if (info.project.name === "desktop") {
    await app.setViewportSize({ width: 1440, height: 900 });
    await app.getByRole("button", { name: "Dateien", exact: true }).click();
    await expect(app.getByRole("complementary", { name: /Datei/ })).toBeVisible();
    await expect(screenOf(app)).toBeVisible();
    // Eine Datei kommt neben das Terminal, die laufende Shell bleibt.
    await app.getByLabel("Dateiquelle").selectOption(`p:${hub.alpha}`);
    await app.getByTestId("files-sidebar").locator('[data-path="README.md"]').click();
    await expect(app.getByTestId("file-viewer")).toBeVisible();
    await expect(screenOf(app)).toBeVisible();
  }
  await expect(screenOf(app)).toContainText("ort-42");
});
