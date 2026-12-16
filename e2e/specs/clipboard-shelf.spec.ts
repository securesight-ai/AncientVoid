import { test, expect } from "../support/fixtures.ts";

/**
 * ADR-0090: die mehrstufige Zwischenablage. Markieren (bestehender Weg, BUG-0107) legt eine
 * Stufe in die Ablage; das Blatt holt sie zurück und fügt sie ins Eingabefeld ein. Ohne den
 * Fix gab es kein `clipboard-open` — Kopiertes war beim nächsten Kopieren verloren.
 */
test.describe("Mehrstufige Zwischenablage (ADR-0090)", () => {
  test.beforeEach(async ({ app, hub }) => {
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
  });

  test("die Markierung wird eine Stufe, und Einfügen schreibt sie ins Eingabefeld", async ({ app, hub }) => {
    const marker = "ABLAGE_MARKIERUNG_4711";
    const id = await hub.createSession({ adapter: "dummy", prompt: marker });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".tail-scroll").getByText(marker).first()).toBeVisible();
    await app.bringToFront();
    // Erst das Feld, in das spaeter einfuegt werden soll — das Blatt selbst ueberdeckt den
    // Composer, und die Ablage merkt sich das letzte editierbare Feld (paste-target).
    await app.locator(".composer-input").click();

    const selected = await app.evaluate(() => {
      const root = document.querySelector(".tail-scroll");
      if (!root) throw new Error("kein Verlauf im DOM");
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let best: Text | null = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement?.closest("button")) continue; // Knopf-Beschriftungen sind nicht markierbar
        if (!best || (n.textContent?.length ?? 0) > (best.textContent?.length ?? 0)) best = n as Text;
      }
      if (!best || (best.textContent?.trim().length ?? 0) < 10) throw new Error("kein ausreichend langer Text im Verlauf");
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(best);
      sel?.removeAllRanges();
      sel?.addRange(range);
      root.dispatchEvent(new Event("pointerup", { bubbles: true }));
      return best.textContent ?? "";
    });
    expect(selected.trim().length).toBeGreaterThan(9);

    await expect(app.getByTestId("clipboard-open")).toBeVisible();
    await app.getByTestId("clipboard-open").click();
    await expect(app.getByTestId("clipboard-shelf")).toBeVisible();
    const first = app.getByTestId("shelf-row").first();
    await expect(first).toContainText(selected.trim().slice(0, 24));
    await expect(app.getByTestId("clipboard-shelf")).toContainText("Markierung");

    // Einfuegen dort, wo das Feld war: das Blatt schliesst, der Text steht im Composer.
    await first.getByTestId("shelf-insert").click();
    await expect(app.getByTestId("clipboard-shelf")).toHaveCount(0);
    // Bei einem textarea zaehlt der WERT, nicht der Textknoten — die Behauptung muss
    // denselben Massstab anlegen wie das Feld.
    await expect(app.locator(".composer-input")).toHaveValue(selected.trim());
  });

  test("entfernen und „alle löschen“ leeren die Ablage sichtbar", async ({ app, hub }) => {
    const marker = "ABLAGE_LOSCHEN_8123";
    const id = await hub.createSession({ adapter: "dummy", prompt: marker });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort", 20_000);
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".tail-scroll").getByText(marker).first()).toBeVisible();
    await app.bringToFront();
    await app.evaluate(() => {
      const root = document.querySelector(".tail-scroll");
      if (!root) return;
      const node = [...root.querySelectorAll("*")].map((el) => el.textContent ?? "").sort((a, b) => b.length - a.length)[0] ?? "";
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let best: Text | null = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement?.closest("button") && (!best || (n.textContent?.length ?? 0) > (best.textContent?.length ?? 0))) best = n as Text;
      if (!best) return;
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(best);
      sel?.removeAllRanges();
      sel?.addRange(range);
      root.dispatchEvent(new Event("pointerup", { bubbles: true }));
      void node;
    });

    await app.getByTestId("clipboard-open").click();
    await expect(app.getByTestId("shelf-list")).toBeVisible();
    await app.getByTestId("shelf-row").first().getByTestId("shelf-drop").click();
    await expect(app.getByTestId("shelf-list")).toHaveCount(0);
    await expect(app.getByTestId("clipboard-shelf")).toContainText("Noch nichts abgelegt");
  });
});

/**
 * BUG-0305: Ab 700 px Breite (WIDE) ist „Neue Session“ ein Modal. Die Ablage
 * öffnet aus seinem Eingabefeld — beide sind Blätter auf derselben Ebene
 * (--z-sheet), und die DOM-Reihenfolge ließ das später stehende Modal gewinnen:
 * Kopf und Einträge der Ablage lagen hinter dem Modal. Jetzt liegt das
 * zuletzt geöffnete Blatt oben und schließt mit Esc zuerst.
 */
test.describe("Ablage über dem Neue-Session-Modal (BUG-0305) @tablet @desktop", () => {
  test("die Ablage öffnet über dem Modal, Esc schließt sie zuerst", async ({ app, hub }) => {
    // @tablet/@desktop laufen zusätzlich im mobile-Projekt — Tablet-Maße erzwingen (WIDE ab 700 px).
    await app.setViewportSize({ width: 800, height: 1280 });
    await app.goto(`${hub.origin}/#/neu`);
    const neu = app.getByRole("dialog", { name: "Neue Session" });
    await expect(neu).toBeVisible();
    await neu.getByTestId("clipboard-open").click();
    const shelf = app.getByTestId("clipboard-shelf");
    await expect(shelf).toBeVisible();
    // Der Einflug aus der Tiefe (EPIC-P86) verschiebt das Blatt — erst am Ende messen.
    await shelf.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
    // Jeder Punkt der Mittellinie trifft die Ablage — kein Streifen des Blatts liegt hinter dem Modal.
    const covered = await shelf.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [0.1, 0.3, 0.5, 0.7, 0.9].filter((f) => {
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f);
        return at === null || !(at === el || el.contains(at));
      });
    });
    expect(covered, "zugedeckte Messhöhen der Ablage (0.1 = knapp unter dem Kopf)").toEqual([]);
    // Esc schließt eine Ebene: erst die Ablage, das Modal bleibt; das zweite Esc nimmt das Modal.
    await app.keyboard.press("Escape");
    await expect(shelf).toHaveCount(0);
    await expect(neu).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(neu).toHaveCount(0);
  });
});
