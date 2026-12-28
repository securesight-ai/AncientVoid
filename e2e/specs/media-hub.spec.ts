import { test, expect, dockGo } from "../support/fixtures.ts";
import { patchCliampState, standIn } from "../support/stand-in.ts";

/**
 * EPIC-P104 (ADR-0147): der Medien-Hub gegen die cliamp-Attrappe — Reiter aus der
 * Registry, Paste → Attrappe ohne Netzwerk (AC-P104-5), blockiertes Embed zeigt
 * Hinweis plus extern-Link statt Leere (AC-P104-2, PM104-2), Spiele bleibt
 * Platzhalterkarte. Die Zeitgrenze AC-P104-6 misst der Integrationstest.
 */
test.use({ hubOptions: { playerCommand: standIn("cliamp") } });

test.describe("Medien-Hub (P104)", () => {
  test("Radio und Titelsuche zeigen den aktuellen Titel und die Warteschlange", async ({ app }) => {
    await dockGo(app, "Medien");
    await app.getByRole("button", { name: /Drone Zone/ }).click();
    await expect(app.locator(".media-player strong").first()).toContainText("128-mp3");
    await app.getByRole("searchbox", { name: /YouTube Music/ }).fill("Nova Orbit");
    await app.getByRole("button", { name: "Suchen und abspielen" }).click();
    await expect(app.locator(".media-player strong").first()).toContainText("Nova Orbit");
    await expect(app.locator(".media-queue li")).toHaveCount(2);
  });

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

  test("Mini-Player rechts der Layout-Buttons, ohne zusätzliche Reihe: Titel, Zustand und Schalter (Nutzerauftrag 04.12.) @desktop", async ({ app, hub }, info) => {
    test.skip(info.project.name === "mobile", "Am Handy ist der Kopf schon belegt (Glocken-Overlay, Fenstersteuerung) — der Mini-Player beginnt mit der Tablet-Stufe.");
    const bar = app.getByRole("toolbar", { name: "Kachel-Layout" });
    await dockGo(app, "Medien");
    // BUG-0356: Die Leiste ist mit Mini-Player so hoch wie ohne — er kostet keine Reihe.
    // 1280 px: Kachel-Aktionen in der zweiten Reihe; 1920 px: eine Reihe; 1200 px: Eck-Glocke;
    // 1688 px: eine Reihe, in der die Tastatur-Zeile dem Mini weichen muss.
    const breiten = [1280, 1920, 1200];
    // „Layout“ (Leiste ein-/ausklappen) und „Auf Bildschirm …“ (EPIC-P128) stehen in derselben Reihe:
    // die knappe Breite wächst um jeden Knopf samt Abstand.
    const toggle = (await app.getByTestId("toggle-layout").boundingBox())!.width;
    const desk = (await bar.getByRole("button", { name: /^Auf Bildschirm/ }).boundingBox())!.width;
    const klamm = 1688 + Math.ceil(toggle) + 6 + Math.ceil(desk) + 6;
    const hoeheOhne: Record<number, number> = {};
    for (const width of [...breiten, klamm]) {
      await app.setViewportSize({ width, height: 720 });
      hoeheOhne[width] = (await bar.boundingBox())!.height;
    }
    await app.setViewportSize({ width: 1280, height: 720 });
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
    // BUG-0353: der Mini-Player gehört in die Kachelleiste, rechts von den Layout-Buttons in
    // derselben Reihe — nicht ans Ende der Icon-Reihe der Listenspalte (dort saß er rechts von
    // der Glocke und die Spalte schnitt seine Tasten ab).
    await expect(bar.getByTestId("media-mini")).toBeVisible();
    for (const width of breiten) {
      await app.setViewportSize({ width, height: 720 });
      // Die Aufteilung folgt der Breite über einen ResizeObserver — auf den Messstand warten.
      await expect.poll(async () => Math.round((await bar.boundingBox())!.height), `Leistenhöhe bei ${width} px`).toBe(Math.round(hoeheOhne[width]!));
      const barBox = await bar.boundingBox();
      const lastLayoutBox = await bar.locator(".tile-layout-btn").last().boundingBox();
      const miniBox = await mini.boundingBox();
      expect(lastLayoutBox && miniBox && miniBox.x >= lastLayoutBox.x + lastLayoutBox.width, "Mini beginnt rechts vom letzten Layout-Button").toBe(true);
      expect(lastLayoutBox && miniBox && miniBox.y < lastLayoutBox.y + lastLayoutBox.height && miniBox.y + miniBox.height > lastLayoutBox.y, "Mini liegt in der Reihe der Layout-Buttons").toBe(true);
      expect(barBox && miniBox && miniBox.x + miniBox.width <= barBox.x + barBox.width, "Mini endet in der Leiste").toBe(true);
      expect(await mini.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "Mini schneidet eigene Tasten ab").toBe(true);
    }
    // Bei eingeklappter Liste sitzt die Glocke im Fenstereck vor dem rechten Ende der Kachelleiste
    // (sonst in der Status-Pille des Listenkopfs, EPIC-P103):
    // die Leiste hält den Platz frei, der Mini-Player endet links von ihr.
    await bar.getByRole("button", { name: "Liste einklappen" }).click();
    await expect(app.locator(".notif-bell.corner")).toBeVisible();
    const cornerBellBox = await app.locator(".notif-bell.corner").boundingBox();
    const narrowBox = await mini.boundingBox();
    expect(cornerBellBox && narrowBox && narrowBox.x + narrowBox.width <= cornerBellBox.x, "Mini endet links von der Eck-Glocke").toBe(true);
    await bar.getByRole("button", { name: "Liste ausklappen" }).click();
    await mini.getByRole("button", { name: "Lauter" }).click();
    await expect(mini).toBeVisible();
    // Endet das Medium, ist die Tastatur-Zeile wieder ganz da — auch dort, wo sie dem Mini weichen musste.
    await app.setViewportSize({ width: klamm, height: 720 });
    await expect.poll(async () => Math.round((await bar.boundingBox())!.height), `Leistenhöhe bei ${klamm} px`).toBe(Math.round(hoeheOhne[klamm]!));
    await expect(bar.locator(".tile-keys")).toBeHidden();
    // Die Attrappe meldet, was in ihrer State-Datei steht: kein Titel mehr, kein Medium.
    await patchCliampState(hub, { state: "stopped", track: null });
    await expect(mini).toHaveCount(0, { timeout: 10_000 });
    await expect(bar.locator(".tile-keys")).toBeVisible();
    expect(Math.round((await bar.boundingBox())!.height), "Leistenhöhe nach dem Medium").toBe(Math.round(hoeheOhne[klamm]!));
  });
});
