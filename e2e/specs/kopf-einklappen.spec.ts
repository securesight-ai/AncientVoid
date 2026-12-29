import { test, expect } from "../support/fixtures.ts";

/**
 * P0062: Am Handy verdeckte der Session-Kopf (Chips, Reiter, Infoblock, letzter Auftrag) den Chat.
 * Ein Griff klappt ihn zusammen, das Gerät merkt sich die Wahl; die Ergebnis-Karten stehen am
 * Handy als kompakte Zeilen und lassen sich einklappen.
 */
test.describe("Kopfbereich und Ergebnisse am Handy (P0062)", () => {
  test("Griff klappt Kopf zusammen, bleibt nach Neuladen, Ergebnisse kompakt und einklappbar", async ({ app, hub }, info) => {
    test.skip(info.project.name !== "mobile", "Griff gibt es nur unter 1024 px");
    const id = await hub.createSession({ adapter: "opencode", prompt: "ERGEBNIS Erstell mir ein Chart" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.artifact_saved"), "Ergebnisse gesichert", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();

    const griff = app.getByTestId("head-fold");
    const reiter = app.locator(".session-live .subtabs-wrap");
    const verlauf = app.locator(".session-live .tail-scroll").first();
    await expect(reiter).toBeVisible();
    const vorher = (await verlauf.boundingBox())!.y;

    await griff.click();
    await expect(griff).toHaveAttribute("aria-expanded", "false");
    await expect(reiter).toBeHidden();
    await expect(app.locator(".session-live .session-top-meta")).toBeHidden();
    const nachher = (await verlauf.boundingBox())!.y;
    expect(vorher - nachher).toBeGreaterThan(60);

    await app.reload();
    await expect(app.getByTestId("head-fold")).toHaveAttribute("aria-expanded", "false");
    await expect(reiter).toBeHidden();

    // Ergebnisse: eine Zeile je Datei, nicht die 148-px-Kachel.
    const zeile = app.getByTestId("artifacts-row");
    const karte = zeile.locator('[data-testid="artifact-card"][data-path="output/bericht.md"]');
    await karte.scrollIntoViewIfNeeded();
    const box = (await karte.boundingBox())!;
    expect(box.width).toBeGreaterThan(250);
    expect(box.height).toBeLessThan(110);
    await app.screenshot({ path: info.outputPath("kopf-eingeklappt.png") });
    await zeile.locator("summary").click();
    await expect(karte).toBeHidden();

    await app.getByTestId("head-fold").click();
    await expect(reiter).toBeVisible();
  });
});
