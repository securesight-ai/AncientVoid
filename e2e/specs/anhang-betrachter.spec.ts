import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P92 T92.6: Ein Anhang, der kein Bild ist, öffnet den Betrachter (EPIC-P46) statt des
 * Auslesetexts — mit Download; auch über den Deep-Link `#/anhang/<id>`. Ein PDF ohne Textlayer
 * ist der Fall, der vorher nur „Kein Text im Bild erkannt“ zeigte (Epic §3.1, Befund 5).
 */
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

test.describe("Anhang im Betrachter (EPIC-P92)", () => {
  test("hochgeladenes PDF: Chip öffnet den Betrachter mit Download; Deep-Link zeigt dasselbe", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Start" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "first answer");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
    await app.getByLabel("Dateien anhängen").setInputFiles({ name: "bericht.pdf", mimeType: "application/pdf", buffer: PDF });
    await app.locator(".composer-input").fill("Was steht im Bericht?");
    await app.getByRole("button", { name: "Senden" }).click();
    const eigene = app.locator(".event.own").last();
    await eigene.getByRole("button", { name: /bericht\.pdf/ }).click();

    const blatt = app.getByTestId("attachment-file-view");
    await expect(blatt).toBeVisible();
    await expect(blatt.locator(".file-viewer-path")).toHaveText("bericht.pdf");
    await expect(blatt.getByRole("button", { name: "Download" })).toBeVisible();
    // Kein Auslesetext mehr, kein Diagnose-Knopf, kein Datei-Feedback: ein Anhang ist kein Arbeitsordner.
    await expect(blatt.locator(".attachment-text")).toHaveCount(0);
    await expect(blatt.getByRole("button", { name: "Diagnose" })).toHaveCount(0);
    const [download] = await Promise.all([app.waitForEvent("download"), blatt.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("bericht.pdf");
    await app.keyboard.press("Escape");
    await expect(blatt).toHaveCount(0);

    // Deep-Link: dieselbe Ansicht ohne offene Session.
    const prompts = (await hub.events(id)).filter((e) => e.payload.kind === "session.prompt");
    const anhang = (prompts.at(-1)!.payload as { attachments?: { id: string; name: string }[] }).attachments!.find((a) => a.name === "bericht.pdf")!;
    await app.goto(`${hub.origin}/#/anhang/${anhang.id}`);
    const tief = app.getByTestId("attachment-file-view");
    await expect(tief).toBeVisible();
    await expect(tief.locator(".file-viewer-path")).toHaveText("bericht.pdf");
  });
});
