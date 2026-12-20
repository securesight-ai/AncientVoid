import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, sessionTab } from "../support/fixtures.ts";
import { startScratch } from "../support/scratch-web.ts";

/**
 * EPIC-P119 T119.6 (AC-P119-3/4/8): ein laufender Befehl mit Loopback-Adresse öffnet den Browser genau einmal;
 * eine fremde Adresse öffnet nichts; ein Antwortentwurf hält das automatische Öffnen zurück.
 * Die Scratch-Origin steht nicht in browserOrigins — nur der laufende Befehl gibt den Port frei (ADR-0156).
 */
const scratch = await startScratch();
test.beforeEach(() => test.setTimeout(60_000));

function standIn(project: string, scripts: Record<string, string>): void {
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "standin", scripts }));
}

const sleepForever = `node -e "console.log(process.argv[1]); setInterval(()=>{}, 1e9)"`;

test.describe("Browser aus Befehlen (EPIC-P119 T119.6)", () => {
  test("Loopback in der Ausgabe öffnet den Browser genau einmal; eine fremde Adresse öffnet nichts @desktop @tablet", async ({ app, hub }) => {
    standIn(hub.alpha, {
      fremd: `${sleepForever} "Docs: https://example.com/frontend"`,
      frontend: `${sleepForever} "Local: ${scratch.origin}/"`,
    });
    const id = await hub.createSession({ adapter: "dummy", workspaceMode: "direct", confirmDirty: true });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Befehle");
    await app.getByRole("button", { name: "npm run fremd ausführen" }).click();
    await expect(app.getByRole("button", { name: "npm run fremd stoppen" })).toBeVisible();
    await expect(app.getByTestId("browser-panel")).toHaveCount(0);
    await expect(app.getByRole("button", { name: /Im Browser öffnen/ })).toHaveCount(0);

    await app.getByRole("button", { name: "npm run frontend ausführen" }).click();
    await expect(app.getByTestId("browser-panel")).toBeVisible({ timeout: 20_000 });
    await expect(app.getByLabel("Adresse")).toHaveValue(`${scratch.origin}/`, { timeout: 20_000 });
    await app.getByRole("button", { name: "Browser schließen" }).click();
    await expect(app.getByTestId("browser-panel")).toHaveCount(0);
    await sessionTab(app, "Befehle");
    await expect(app.getByRole("button", { name: "npm run frontend: Im Browser öffnen" })).toBeVisible();
    await app.waitForResponse((r) => r.url().includes(`/api/sessions/${id}/actions`) && r.request().method() === "GET");
    await expect(app.getByTestId("browser-panel")).toHaveCount(0);
  });

  test("ein Antwortentwurf hält das automatische Öffnen zurück; der Knopf bleibt @desktop @tablet", async ({ app, hub }) => {
    standIn(hub.alpha, { frontend: `${sleepForever} "Local: ${scratch.origin}/"` });
    const id = await hub.createSession({ adapter: "dummy", workspaceMode: "direct", confirmDirty: true });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByPlaceholder("Antworten…").fill("Bitte den Entwurf behalten");
    await sessionTab(app, "Befehle");
    await app.getByRole("button", { name: "npm run frontend ausführen" }).click();
    await expect(app.getByRole("button", { name: "npm run frontend: Im Browser öffnen" })).toBeVisible({ timeout: 20_000 });
    await expect(app.getByTestId("browser-panel")).toHaveCount(0);
    await app.getByRole("button", { name: "npm run frontend: Im Browser öffnen" }).click();
    await expect(app.getByTestId("browser-panel")).toBeVisible();
    await expect(app.getByLabel("Adresse")).toHaveValue(`${scratch.origin}/`, { timeout: 20_000 });
  });

  test("„Mehr“ führt keinen Eintrag „Browser“ mehr @desktop @tablet", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const bar = app.locator(".subtabs-wrap").first();
    await bar.locator('[aria-haspopup="menu"]').click();
    await expect(bar.getByRole("menu", { name: "Weitere Ansichten" }).getByRole("menuitem", { name: "Browser", exact: true })).toHaveCount(0);
    await expect(bar.getByRole("menu", { name: "Weitere Ansichten" }).getByRole("menuitem", { name: "Geräte", exact: true })).toBeVisible();
  });
});
