import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P92 (ADR-0130): Was ein Agent erzeugt, steht als Karte unter der Antwort — ohne Zutun des
 * Agenten, ohne Token. Der Stand-in („ERGEBNIS") schreibt ein Bild und einen Markdown-Bericht mit
 * relativem Bild, nennt beides in der Antwort. Karte: Miniatur, Öffnen, Herunterladen, Sichern.
 * Datei-Links in der Antwort führen in den Datei-Tab der eigenen Session.
 */
test.describe("Ergebnisse im Chat (EPIC-P92)", () => {
  async function chatOeffnen(app: Page, hub: TestHub, id: string): Promise<void> {
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
  }

  test("Karte unter der Antwort: Miniatur, gesichert, Öffnen zeigt den Bericht mit relativem Bild, Download trägt den Namen", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "ERGEBNIS Erstell mir ein Chart" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.artifact_saved"), "Ergebnisse gesichert", 20_000);
    await chatOeffnen(app, hub, id);

    const zeile = app.getByTestId("artifacts-row");
    await expect(zeile).toBeVisible();
    const karten = zeile.getByTestId("artifact-card");
    await expect(karten).toHaveCount(2);
    // Bild: Miniatur kommt lazy, erst im Sichtbereich; Benanntes ist automatisch dauerhaft.
    const bild = zeile.locator('[data-testid="artifact-card"][data-path="output/chart.png"]');
    await bild.scrollIntoViewIfNeeded();
    await expect(bild.locator("img")).toBeVisible();
    await expect(bild.getByTestId("artifact-saved")).toHaveText(/dauerhaft gesichert/);
    const bericht = zeile.locator('[data-testid="artifact-card"][data-path="output/bericht.md"]');
    await expect(bericht).toContainText("bericht.md");
    await expect(bericht).not.toContainText("Bild"); // Glyphe statt Bytes: Markdown lädt nichts in den Chat

    // Öffnen: der Bericht im Betrachter — mit dem relativen Bild (T92.9).
    await bericht.getByRole("button", { name: "Öffnen", exact: true }).click();
    const viewer = app.getByTestId("file-viewer");
    await expect(viewer).toBeVisible();
    await expect(viewer.getByTestId("md-view")).toContainText("Bericht");
    await expect(viewer.getByTestId("md-img")).toBeVisible();

    // Herunterladen: Originalbytes unter Originalnamen.
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
    const zeile2 = app.getByTestId("artifacts-row");
    await zeile2.locator('[data-testid="artifact-card"][data-path="output/chart.png"]').scrollIntoViewIfNeeded();
    const [download] = await Promise.all([app.waitForEvent("download"), zeile2.locator('[data-testid="artifact-card"][data-path="output/chart.png"]').getByRole("button", { name: "Herunterladen" }).click()]);
    expect(download.suggestedFilename()).toBe("chart.png");
  });

  test("relative Datei-Links in der Antwort bleiben in der App und öffnen den Datei-Tab", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "ERGEBNIS Zweiter Lauf" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant" && /Fertig: \[Chart\]/.test(JSON.stringify(e.payload))), "Antwort mit Links");
    await chatOeffnen(app, hub, id);
    const link = app.locator("a.file-link", { hasText: "Bericht" }).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /#\/sessions\/.+\/datei\/output\/bericht\.md$/);
    await link.click();
    await expect(app.getByTestId("file-viewer").getByTestId("md-view")).toContainText("Bericht");
    // Externe Links bleiben, was sie sind (BUG-0290/P85): hier gibt es keinen.
    await expect(app.locator(".event.assistant a[target=_blank]")).toHaveCount(0);
  });
});
