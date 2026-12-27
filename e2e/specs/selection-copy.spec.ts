import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * Markieren → Auto-Zwischenablage (Nutzer-Anforderung 2026-10-30): Eine
 * fertige Textauswahl im Session-Verlauf landet ohne extra Kopieren-Knopf in
 * der Zwischenablage und quittiert sichtbar. Auswahl darf dabei nie still
 * verloren gehen — der Flash ist der Beleg, dass kopiert wurde.
 */
test.describe("Markieren kopiert in die Zwischenablage", () => {
  test("fertige Auswahl im Verlauf liegt danach im Clipboard @desktop", async ({ app, hub }) => {
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    const marker = "MARKIER_MICH_12345";
    const id = await hub.createSession({ adapter: "dummy", prompt: marker });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".session-live")).toBeVisible();
    await expect(app.locator(".tail-scroll").getByText(marker).first()).toBeVisible();
    // Clipboard-Schreiben verlangt ein fokussiertes Dokument — wer markiert, hat den Fokus (BUG-0143).
    await app.bringToFront();

    // Längsten Textknoten im Verlauf deterministisch auswählen (kein Echo-
    // Wissen über den Dummy nötig) und das Auswahl-Ende als pointerus
    // auslösen — Rückgabe ist der erwartete Clipboard-Inhalt.
    const selected = await app.evaluate(() => {
      const root = document.querySelector(".tail-scroll");
      if (!root) throw new Error("kein Verlauf im DOM");
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let best: Text | null = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        // Beschriftungen von Knöpfen sind nicht markierbar.
        if (n.parentElement?.closest("button")) continue;
        if (!best || (n.textContent?.length ?? 0) > (best.textContent?.length ?? 0)) best = n as Text;
      }
      if (!best || (best.textContent?.trim().length ?? 0) < 10) throw new Error("kein ausreichend langer Text im Verlauf");
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(best);
      sel?.removeAllRanges();
      sel?.addRange(range);
      document.querySelector(".tail-scroll")!.dispatchEvent(new Event("pointerup", { bubbles: true }));
      return best.textContent ?? "";
    });

    await expect(app.locator(".copy-flash")).toBeVisible();
    await expect
      .poll(() =>
        app.evaluate(() => (globalThis as unknown as { navigator: { clipboard: { readText(): Promise<string> } } }).navigator.clipboard.readText()),
      )
      .toBe(selected);
  });

  test("Auswahl im Eingabefeld wird NICHT auto-kopiert @desktop", async ({ app, hub }) => {
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    const id = await hub.createSession({ adapter: "dummy", prompt: "hallo" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const field = app.getByPlaceholder("Antworten…");
    await field.fill("EINGABEFELD_NICHT_KOPIEREN");
    await field.selectText();
    await app.evaluate(() => document.querySelector(".tail-scroll")!.dispatchEvent(new Event("pointerup", { bubbles: true })));
    // Kein Flash — die Auswahl liegt außerhalb des Verlaufs.
    await expect(app.locator(".copy-flash")).toHaveCount(0);
  });

  /** Eine fertige Dummy-Session mit eigener Nachricht und Antwort, im Chat geöffnet. */
  async function openSession(app: Page, hub: TestHub, marker: string) {
    const id = await hub.createSession({ adapter: "dummy", prompt: marker });
    // Erst mit dem Ende des Zuges steht der Block im Strom; ein Live-Frame trägt keinen Text.
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".session-live")).toBeVisible();
    return id;
  }

  /** Antwort der Dummy-Session und die letzte „Kopieren“-Taste darunter. */
  async function answerAndCopyButton(app: Page, hub: TestHub, marker: string) {
    const id = await openSession(app, hub, marker);
    // Die Antwort des Dummy-Adapters steht in der Zusammenfassung des Blocks.
    const answer = (await hub.events(id)).findLast((e) => e.type === "assistant");
    if (!answer) throw new Error("keine Antwort im Strom");
    const button = app.locator(".copy-btn").last();
    await button.scrollIntoViewIfNeeded();
    return { answer: answer.summary, button };
  }

  /** BUG-0478: Am Handy war „Kopieren“ ein 17 px hohes Wort — zu klein für einen Finger. */
  test("„Kopieren“ trifft auch, wo der Finger neben dem Wort landet", async ({ app, hub }) => {
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    const marker = "KOPIEREN_TREFFEN_12345";
    // Die eigene Nachricht: Unter ihrem „Kopieren“ steht nichts, dahinter die freie Fläche der Zeile.
    await openSession(app, hub, marker);
    const button = app.locator(".event.user .copy-btn").last();
    await button.scrollIntoViewIfNeeded();
    await app.bringToFront();
    await app.evaluate(() => navigator.clipboard.writeText("VORHER"));
    const box = (await button.boundingBox())!;
    // 9 px unter dem Wort: in der Zeile (7 px Innenabstand) und im Abstand zur nächsten (6 px).
    await app.touchscreen.tap(box.x + box.width / 2, box.y + box.height + 9);
    await expect(button).toHaveText("Kopiert");
    await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(marker);
  });

  /** BUG-0478 (Review): „Vorlesen“ steht direkt unter „Kopieren“ — die Fläche darf es nicht verdecken. */
  test("„Vorlesen“ unter „Kopieren“ behält seine eigene Fläche", async ({ app, hub }) => {
    await openSession(app, hub, "KOPIEREN_VORLESEN_12345");
    const vorlesen = app.locator(".event.assistant .tts-btn").last();
    await expect(vorlesen).toBeVisible();
    await vorlesen.evaluate((b) => b.scrollIntoView({ block: "center" }));
    // Geometrie statt Klick: Der Knopf pulsiert im Zustand „einrichten“ und gilt für Playwright nie als ruhig.
    // Gemessen wird unter der Mitte von „Kopieren“ — dort lag die Fläche vor der Korrektur.
    const trifftVorlesen = await vorlesen.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const kopieren = b.previousElementSibling?.getBoundingClientRect();
      const x = kopieren ? kopieren.left + kopieren.width / 2 : r.left + r.width / 2;
      const hit = document.elementFromPoint(x, r.top + r.height / 2);
      return hit === b || b.contains(hit);
    });
    expect(trifftVorlesen).toBe(true);
  });

  /** BUG-0478: Lehnt die Clipboard-API ab (Handy, Seite ohne Fokus), schreibt der Rückfall — derselbe Tipp. */
  test("Lehnt die Clipboard-API ab, kopiert die App über den Rückfall", async ({ app, hub }) => {
    await app.context().grantPermissions(["clipboard-read"], { origin: hub.origin });
    await app.addInitScript(() => {
      const rejected = () => Promise.reject(new DOMException("Document is not focused.", "NotAllowedError"));
      Object.defineProperty(navigator.clipboard, "writeText", { value: rejected, configurable: true });
    });
    const { answer, button } = await answerAndCopyButton(app, hub, "KOPIEREN_RUECKFALL_12345");
    // Das Initialskript gilt für neue Dokumente; der Session-Link ist nur ein Hashwechsel.
    await app.reload();
    await app.bringToFront();
    await expect(button).toBeVisible();
    await button.tap();
    await expect(button).toHaveText("Kopiert");
    await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(answer);
  });
});
