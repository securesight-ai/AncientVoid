import { test, expect, dockGo } from "../support/fixtures.ts";
import { standIn } from "../support/stand-in.ts";

/**
 * EPIC-P104 (ADR-0147): der Medien-Hub gegen die cliamp-Attrappe — Reiter aus der
 * Registry, Paste → Attrappe ohne Netzwerk (AC-P104-5), blockiertes Embed zeigt
 * Hinweis plus extern-Link statt Leere (AC-P104-2, PM104-2), Spiele bleibt
 * Platzhalterkarte. Die Zeitgrenze AC-P104-6 misst der Integrationstest.
 */
test.use({ hubOptions: { playerCommand: standIn("cliamp") } });

test.describe("Medien-Hub (P104)", () => {
  test("die Tab-Leiste rendert die Registry, der aktive Reiter folgt der URL", async ({ app }) => {
    await dockGo(app, "Medien");
    const tabs = app.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    await tabs.nth(4).click(); // Spiele (order 90)
    await expect(app).toHaveURL(/#\/medien\/games$/);
    await expect(app.getByText("Games sind über die Tab-Registry")).toBeVisible();
    await tabs.nth(0).click(); // zurück zur Analyse — die URL bleibt unbewegt beim Standard
    await expect(app).toHaveURL(/#\/medien$/);
  });

  test("AC-P104-2: blockiertes Embed bleibt bedienbar — Karte mit extern-öffnen-Link statt Leere", async ({ app }) => {
    await app.route("https://www.deezer.com/**", (route) => void route.abort());
    await dockGo(app, "Medien");
    await app.getByRole("tab", { name: "Streaming" }).click();
    // Die Deezer-Karte ist blockiert — sie behält ihre Bedienung (PM104-2). Der
    // Lade-Hinweis selbst wird im Komponententest geprüft: ein abgebrochener Iframe
    // meldet dem Browser `load`, seine Dauer ist hier nicht deterministisch.
    await expect(app.locator('a[href="https://www.deezer.com/"]')).toBeVisible();
    await expect(app.locator('a[href="https://open.spotify.com/"]')).toBeVisible();
  });

  test("AC-P104-5: URL pasten → Queue und Status über die Attrappe, Live-Update ohne Reload", async ({ app }) => {
    await dockGo(app, "Medien");
    await app.getByRole("tab", { name: "YouTube" }).click();
    await app.getByLabel("YouTube-URL einfügen").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await app.getByRole("button", { name: "Einfügen und abspielen" }).click();
    await expect(app.getByText("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeVisible();
    await app.getByRole("tab", { name: "Player" }).click();
    // Die Attrappendatei meldet das Queue-Element nach dem `open`; die UI aktualisiert
    // über den SSE-Kanal (Poll-Fallback 2 s) — hier mit Luft, die Grenze misst der Integrationstest.
    await expect(app.getByRole("listitem").filter({ hasText: "E2E Video" })).toBeVisible({ timeout: 10_000 });
  });
});
