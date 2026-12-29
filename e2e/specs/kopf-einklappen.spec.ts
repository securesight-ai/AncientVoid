import { test, expect, sessionTab } from "../support/fixtures.ts";

/**
 * P0062, ADR-0185: Am Handy verdeckten Kopf und Ergebnis-Karten den Chat. Der Kopf ist jetzt immer nur eine Zeile, auch nach
 * Neuladen und ohne Griff; die Ergebnis-Karten stehen als kompakte Zeilen und lassen sich einklappen.
 */
test.describe("Kopf und Ergebnisse am Handy (P0062)", () => {
  test("der Kopf ist eine Zeile, der Verlauf beginnt direkt darunter, Ergebnisse kompakt und einklappbar", async ({ app, hub }, info) => {
    test.skip(info.project.name !== "mobile", "Maße für das Handy");
    const id = await hub.createSession({ adapter: "opencode", prompt: "ERGEBNIS Erstell mir ein Chart" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.artifact_saved"), "Ergebnisse gesichert", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const verlauf = app.locator(".session-live .tail-scroll").first();
    await expect.poll(async () => (await verlauf.boundingBox())!.y).toBeLessThanOrEqual(80);
    await app.reload();
    await expect.poll(async () => (await verlauf.boundingBox())!.y).toBeLessThanOrEqual(80);

    // Ergebnisse: eine Zeile je Datei, nicht die 148-px-Kachel.
    const zeile = app.getByTestId("artifacts-row");
    const karte = zeile.locator('[data-testid="artifact-card"][data-path="output/bericht.md"]');
    await karte.scrollIntoViewIfNeeded();
    const box = (await karte.boundingBox())!;
    expect(box.width).toBeGreaterThan(250);
    expect(box.height).toBeLessThan(110);
    await app.screenshot({ path: info.outputPath("kopf-eine-zeile.png") });
    await zeile.locator("summary").click();
    await expect(karte).toBeHidden();
  });
});
