import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/**
 * Nutzerwunsch 2026-12-03: Die Antwort steht im Chat schon vollständig gerendert — ein Klick klappt keinen
 * ungerenderten Abdruck mehr auf. Dafür werden Dateien, die die Antwort nur nennt (nackt oder in Backticks),
 * klickbar und öffnen den Datei-Tab; Markdown-Links prüft ergebnisse-im-chat.spec.ts.
 */
test.describe("Dateipfade im Chat", () => {
  async function chatOeffnen(app: Page, hub: TestHub, id: string): Promise<void> {
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
  }

  test("ein Klick auf die Antwort klappt keinen ungerenderten Abdruck auf", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort da");
    await chatOeffnen(app, hub, id);
    const antwort = app.locator(".tail-scroll .event.assistant").last();
    await expect(antwort).toContainText("Antwort auf: Kurz");
    await antwort.locator(".meta").click();
    await expect(antwort).toHaveClass(/\bno-detail\b/);
    await expect(antwort.locator(".event-detail")).toHaveCount(0);
    // Die eigene Nachricht steht genauso vollständig da.
    const eigene = app.locator(".tail-scroll .event.user.own").first();
    await eigene.locator(".meta").click();
    await expect(eigene.locator(".event-detail")).toHaveCount(0);
  });

  test("genannte Dateien — nackt oder in Backticks — öffnen den Datei-Tab", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "ERGEBNIS Siehe output/bericht.md und `output/bericht.md:3`" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.artifact_saved"), "Ergebnisse gesichert", 20_000);
    await chatOeffnen(app, hub, id);
    const antwort = app.locator(".tail-scroll .event.assistant").last();
    const nackt = antwort.locator("a.file-link", { hasText: /^output\/bericht\.md$/ });
    const inBackticks = antwort.locator("a.file-link", { has: app.locator("code", { hasText: "output/bericht.md:3" }) });
    await expect(nackt).toHaveAttribute("href", /#\/sessions\/.+\/datei\/output\/bericht\.md$/);
    await expect(inBackticks).toHaveAttribute("href", /#\/sessions\/.+\/datei\/output\/bericht\.md$/);
    for (const link of [nackt, inBackticks]) {
      await link.click();
      await expect(app.getByTestId("file-viewer").getByTestId("md-view")).toContainText("Bericht");
      await app.getByRole("button", { name: "Chat" }).click();
    }
  });
});
