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
    await expect(tabs).toHaveCount(4);
    await tabs.nth(3).click(); // Spiele (order 90)
    await expect(app).toHaveURL(/#\/medien\/games$/);
    await expect(app.getByText("Games sind über die Tab-Registry")).toBeVisible();
    await tabs.nth(0).click(); // zurück zum Standardreiter Player — der Standard lässt die URL unbewegt
    await expect(app).toHaveURL(/#\/medien$/);
  });

  test("AC-P104-2: blockiertes Embed bleibt bedienbar — Karte mit extern-öffnen-Link statt Leere", async ({ app }) => {
    await dockGo(app, "Medien");
    await app.getByRole("tab", { name: "Streaming" }).click();
    // Die Startseite ist bei beiden Anbietern kein Embed (Praxis 04.12.) — die Karten
    // zeigen Hinweis plus extern-öffnen-Link (PM104-2). Der Embed-Pfad selbst wird im
    // Komponententest geprüft (mediaEmbedUrl), das Eintragen im Feld im Gerätefalle P000.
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

  test("Mini-Player im Kopf: Titel, Zustand und Schalter neben den Icon-Buttons (Nutzerauftrag 04.12.) @desktop", async ({ app }, info) => {
    test.skip(info.project.name === "mobile", "Am Handy ist der Kopf schon belegt (Glocken-Overlay, Fenstersteuerung) — der Mini-Player beginnt mit der Tablet-Stufe.");
    await dockGo(app, "Medien");
    await app.getByRole("tab", { name: "YouTube" }).click();
    await app.getByLabel("YouTube-URL einfügen").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await app.getByRole("button", { name: "Einfügen und abspielen" }).click();
    const mini = app.getByTestId("media-mini");
    await expect(mini).toBeVisible({ timeout: 10_000 });
    await expect(mini.getByText(/E2E Video dQw4w9WgXcQ/)).toBeVisible();
    // Die Attrappe meldet „playing" (paste startete explizit) — der Schalter zeigt Pause.
    await expect(mini.getByRole("button", { name: "Pause" })).toBeVisible();
    await mini.getByRole("button", { name: "Pause" }).click();
    await expect(mini.getByRole("button", { name: "Wiedergabe" })).toBeVisible({ timeout: 10_000 });
    // Lauter/leiser gehen durchs Kontroll-Fenster (volume.adjust) — die Attrappe quittiert.
    await mini.getByRole("button", { name: "Lauter" }).click();
    await expect(mini).toBeVisible();
    // BUG-0353: der Mini-Player gehört zur Button-Gruppe im Kopf, nicht an den Rand
    // der Listenspalte — er muss rechts vom Status-Button sitzen.
    const statusBox = await app.getByRole("button", { name: "Status" }).boundingBox();
    const miniBox = await mini.boundingBox();
    expect(statusBox && miniBox && miniBox.x >= statusBox.x + statusBox.width).toBe(true);
  });
});
