import { test, expect, enableProductDepth3d, sessionTab } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/** EPIC-P18: up to four sessions as tiles on a wide screen. */
test.describe("Desktop-Workspace (EPIC-P18)", () => {
  test.use({ viewport: { width: 2560, height: 1440 } });

  const card = (app: Page, text: string) => app.locator(".split-list .session-card").filter({ hasText: text }).locator(".session-open");
  const tile = (app: Page, n: number) => app.locator(`.tile[data-tile="${n}"]`);

  test("P113: Nach Kachelwechsel und Rückkehr zum Chat bleibt die verdichtete Antwort sichtbar", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "VERDICHTEN" });
    await hub.createSession({ adapter: "opencode", prompt: "Zweite Aufgabe" });
    await card(app, "VERDICHTEN").click();
    const first = tile(app, 1);
    await sessionTab(first, "Details");
    await app.getByRole("button", { name: "Layout lösen" }).click();
    await card(app, "Zweite Aufgabe").click({ modifiers: ["Control"] });
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Verdichtung beendet");
    await app.keyboard.press("Alt+1");
    await expect(first).toHaveClass(/focused/);
    await expect(first.locator(".tail-scroll .event.assistant")).toContainText("Der Kontext ist fast voll.");
    await expect(first.locator(".turn-kontext")).toContainText("Kontext verdichtet");
  });

  test("Strg-Klick öffnet weitere Kacheln bis 2×2, jede Kachel zeigt ihre Session mit Token-Zeile (AC-P18-2)", async ({ app, hub }) => {
    for (const name of ["Eins", "Zwei", "Drei", "Vier"]) await hub.createSession({ adapter: "opencode", prompt: `Aufgabe ${name}` });
    await card(app, "Aufgabe Eins").click();
    // Default ist fixiert — zum Wachsen erst lösen.
    await app.getByRole("button", { name: "Layout lösen" }).click();
    await card(app, "Aufgabe Zwei").click({ modifiers: ["Control"] });
    await expect(app.getByRole("button", { name: "Zwei nebeneinander" })).toHaveAttribute("aria-pressed", "true");
    await card(app, "Aufgabe Drei").click({ modifiers: ["Control"] });
    await card(app, "Aufgabe Vier").click({ modifiers: ["Control"] });
    await expect(app.getByRole("button", { name: "Vier als Raster" })).toHaveAttribute("aria-pressed", "true");
    for (const [n, name] of ["Eins", "Zwei", "Drei", "Vier"].entries()) {
      await expect(tile(app, n + 1).locator(".session-top-title")).toHaveText(`Aufgabe ${name}`);
      // EPIC-P43 T43.4: die Statuszeile zeigt nur Gemessenes; die Attrappe meldet Tokens, kein Kontextfenster.
      await expect(tile(app, n + 1).locator(".run-tokens")).toContainText("Tokens");
    }
    await expect(tile(app, 4)).toHaveClass(/focused/);
    // EPIC-P86 T86.4: Text bleibt scharf — die fokussierte Kachel trägt
    // KEINEN Transform (Nutzerfund 26.11.2026: Dauer-Skalierung machte den
    // Text unscharf). Puls und Farbe folgen dem Zustand; diese Dummy-Sessions
    // sind nach dem Lauf still, daher kein Gluh-Puls hier — der steht im
    // Test unten mit einer dauerhaft arbeitenden Session.
    await expect(tile(app, 4)).toHaveCSS("transform", "none");
    await expect(tile(app, 1)).toHaveCSS("animation-name", "none");
    // EPIC-P86 T86.7: die Karte links zeigt die Kachel-Nummer — dieselbe wie
    // .tile-no, damit die Sessions ihren Fenstern zuzuordnen sind.
    for (const [n, name] of ["Eins", "Zwei", "Drei", "Vier"].entries()) {
      await expect(card(app, `Aufgabe ${name}`).locator(".card-tile-no")).toHaveText(String(n + 1));
    }
    // EPIC-P119 T119.4: die Nummer steht rechts oben in der Ecke der Karte — in der Titelzeile zwischen
    // Titel und Zustand, nicht mehr vor dem Aktivitätstext.
    for (const name of ["Eins", "Zwei", "Drei", "Vier"]) {
      const open = card(app, `Aufgabe ${name}`);
      const [nr, titel, zustand, aktivitaet] = await Promise.all([
        open.locator(".card-tile-no").boundingBox(),
        open.locator(".session-title").boundingBox(),
        open.locator(".row > .status").boundingBox(),
        open.locator(".session-activity").boundingBox(),
      ]);
      expect(nr).not.toBeNull();
      expect(titel).not.toBeNull();
      expect(zustand).not.toBeNull();
      expect(aktivitaet).not.toBeNull();
      // senkrecht in der Titelzeile (Toleranz 4 px für den größeren Chip) …
      expect(nr!.y).toBeGreaterThanOrEqual(titel!.y - 4);
      expect(nr!.y + nr!.height).toBeLessThanOrEqual(titel!.y + titel!.height + 4);
      // … nicht in der Aktivitätszeile, …
      expect(nr!.y + nr!.height).toBeLessThanOrEqual(aktivitaet!.y);
      // … rechts: hinter dem Titel und vor dem Zustand am rechten Rand.
      expect(nr!.x).toBeGreaterThanOrEqual(titel!.x + titel!.width);
      expect(nr!.x + nr!.width).toBeLessThanOrEqual(zustand!.x + 1);
      expect(zustand!.x + zustand!.width).toBeGreaterThanOrEqual((await open.boundingBox())!.x + (await open.boundingBox())!.width - 1);
    }
    // Der Titel öffnet seit P90 die Sitzungsdetails; den Zustand zeigt weiter der Kachelkopf.
    const head = tile(app, 1).locator(".session-topbar");
    await expect(head.locator(".session-top-heading .session-top-title")).toHaveText("Aufgabe Eins");
    await expect(head.locator(".session-top-titlerow .status")).toBeVisible();
    // Half-height tiles: every tile folds its controls, not only new ones.
    for (const n of [1, 2, 3, 4]) await expect(tile(app, n).getByRole("button", { name: "Steuerung einblenden" })).toBeVisible();
  });

  test("EPIC-P86 T86.4: der Rand der fokussierten Kachel glüht im Zustands-Puls — arbeitende Session, Text scharf", async ({ app, hub }) => {
    // Glow braucht die Tiefenebene; der E2E-Harness lässt sie sonst aus (fixtures.signIn).
    await enableProductDepth3d(app);
    await hub.createSession({ adapter: "opencode", prompt: "Arbeite LANGSAM" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Ruhig" });
    await card(app, "Arbeite LANGSAM").click();
    await app.getByRole("button", { name: "Layout lösen" }).click();
    await card(app, "Aufgabe Ruhig").click({ modifiers: ["Control"] });
    // Fokus zurück auf Kachel 1 (LANGSAM arbeitet dauerhaft).
    await app.keyboard.press("Alt+1");
    const working = tile(app, 1);
    await expect(working).toHaveClass(/focused/);
    await expect(working.locator(".session-top-titlerow .status")).toHaveAttribute("data-display", "working");
    // arbeitet: Gluh-Puls in Akzentfarbe, Rand und Schatten folgen --depth3d-glow.
    await expect(working).toHaveCSS("animation-name", "depth3d-focus-glow");
    const cssVar = (name: string) => working.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n), name);
    expect(await cssVar("--depth3d-glow")).toBe(await cssVar("--accent"));
    // Nutzerfund 26.11.2026: kein Dauer-Transform auf der Textfläche.
    await expect(working).toHaveCSS("transform", "none");
    // Die ruhige zweite Kachel pulst nicht.
    await expect(tile(app, 2)).toHaveCSS("animation-name", "none");
  });

  test("Layout „Drei nebeneinander“ zeigt drei Kacheln mit zwei ziehbaren Spaltengrenzen", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Drittel" });
    await card(app, "Aufgabe Drittel").click();
    await app.getByRole("button", { name: "Drei nebeneinander" }).click();
    await expect(app.getByRole("button", { name: "Drei nebeneinander" })).toHaveAttribute("aria-pressed", "true");
    await expect(app.locator(".tile")).toHaveCount(3);
    await expect(app.locator(".tile-grid .tile-divider.col")).toHaveCount(2);
    await app.reload();
    await expect(app.getByRole("button", { name: "Drei nebeneinander" })).toHaveAttribute("aria-pressed", "true");
  });

  test("eine Antwort in Kachel 3 geht nur an die Session in Kachel 3 (P18-Premortem 1)", async ({ app, hub }) => {
    const ids: string[] = [];
    for (const name of ["Eins", "Zwei", "Drei"]) ids.push(await hub.createSession({ adapter: "opencode", prompt: `Aufgabe ${name}` }));
    await card(app, "Aufgabe Eins").click();
    await app.getByRole("button", { name: "Layout lösen" }).click();
    await card(app, "Aufgabe Zwei").click({ modifiers: ["Control"] });
    await card(app, "Aufgabe Drei").click({ modifiers: ["Control"] });
    const third = tile(app, 3);
    // A half-height tile starts with its controls folded (P18 premortem 3).
    await third.getByRole("button", { name: "Steuerung einblenden" }).click();
    await third.getByPlaceholder("Antworten…").fill("Nur für Drei");
    await third.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(ids[2]!)).some((e) => e.summary.includes("Nur für Drei")), "reply in session three");
    for (const id of ids.slice(0, 2)) expect((await hub.events(id)).some((e) => e.summary.includes("Nur für Drei"))).toBe(false);
  });

  test("Tastatur: Layout wechseln, Fokus, Tauschen, Schließen (AC-P18-3)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Links" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Rechts" });
    await card(app, "Aufgabe Links").click();
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await card(app, "Aufgabe Rechts").click({ modifiers: ["Control"] });
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await app.keyboard.press("Alt+1");
    await expect(tile(app, 1)).toHaveClass(/focused/);
    await app.keyboard.press("Alt+Shift+2");
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Rechts");
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Links");
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await app.keyboard.press("Alt+L");
    await expect(app.getByRole("button", { name: "Drei nebeneinander" })).toHaveAttribute("aria-pressed", "true");
    await app.keyboard.press("Alt+W");
    // Default fixiert: Slot leer, Raster bleibt.
    await expect(app.locator(".tile")).toHaveCount(3);
    await expect(tile(app, 2).locator(".tile-empty")).toBeVisible();
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Rechts");
  });

  test("Layout ist default fixiert: Öffnen nutzt die gewählte Kachel, schon offene Session tauscht den Platz (AC-P128-7)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Alpha" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Beta" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Gamma" });
    await card(app, "Aufgabe Alpha").click();
    await expect(app.getByRole("button", { name: "Layout lösen" })).toHaveAttribute("aria-pressed", "true");
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await card(app, "Aufgabe Beta").click({ modifiers: ["Control"] });
    await expect(app.locator(".tile")).toHaveCount(2);
    // Nur der Strg-Klick wächst (BUG-0268); ein einfacher Klick bleibt im Raster.
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await card(app, "Aufgabe Gamma").click();
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Gamma");
    // Ungesendeter Text gehört zur Session, nicht zur Kachel: er wandert beim Tausch mit.
    await tile(app, 1).locator(".composer textarea").fill("noch nicht gesendet");
    await app.keyboard.press("Alt+2");
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await card(app, "Aufgabe Alpha").click();
    await expect(tile(app, 2)).toHaveClass(/focused/);
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Alpha");
    await expect(tile(app, 2).locator(".composer textarea")).toHaveValue("noch nicht gesendet");
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Gamma");
    await expect(app.locator(".tile")).toHaveCount(2);
  });

  test("Klick in der Liste nimmt die gewählte Kachel, auch wenn eine andere leer ist (AC-P128-7)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Alpha" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Beta" });
    await card(app, "Aufgabe Alpha").click();
    await app.getByRole("button", { name: "Vier als Raster" }).click();
    await app.keyboard.press("Alt+3");
    await expect(tile(app, 3)).toHaveClass(/focused/);
    await card(app, "Aufgabe Beta").click();
    await expect(tile(app, 3).locator(".session-top-title")).toHaveText("Aufgabe Beta");
    await expect(tile(app, 2).locator(".tile-empty")).toBeVisible();
  });

  test("zwei Kürzel im selben Tick arbeiten auf dem Ergebnis des ersten (BUG-0071)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Links" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Rechts" });
    await card(app, "Aufgabe Links").click();
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await card(app, "Aufgabe Rechts").click({ modifiers: ["Control"] });
    await expect(tile(app, 2)).toHaveClass(/focused/);
    // Both keydowns before Preact renders in between — what a fast typist or a loaded machine produces.
    await app.evaluate(() => {
      const key = (code: string, shiftKey: boolean) => window.dispatchEvent(new KeyboardEvent("keydown", { code, altKey: true, shiftKey, bubbles: true, cancelable: true }));
      key("Digit1", false);
      key("Digit2", true);
    });
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Rechts");
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Links");
  });

  test("Alt+1 gleich nach dem Öffnen behält den Fokus (BUG-0285)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Links" });
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Rechts" });
    await card(app, "Aufgabe Links").click();
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await expect(tile(app, 1)).toHaveClass(/focused/);
    // Die Taste kommt, sobald Kachel 2 im DOM steht — vor dem Zeichnen und damit vor passiven Effekten.
    await app.evaluate(() => {
      new MutationObserver((_, observer) => {
        if (!document.querySelector('.tile.focused[data-tile="2"]')) return;
        observer.disconnect();
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit1", altKey: true, bubbles: true, cancelable: true }));
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await card(app, "Aufgabe Rechts").click({ modifiers: ["Control"] });
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Rechts");
    await expect(tile(app, 1)).toHaveClass(/focused/);
    await app.waitForTimeout(500);
    await expect(tile(app, 1)).toHaveClass(/focused/);
  });

  test("nach Reload sind Layout und Belegung gleich; eine gelöschte Session sagt es (AC-P18-3, Premortem 4)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Bleibt" });
    const gone = await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Geht" });
    await card(app, "Aufgabe Bleibt").click();
    await app.getByRole("button", { name: "Zwei übereinander" }).click();
    await card(app, "Aufgabe Geht").click({ modifiers: ["Control"] });
    await app.reload();
    await expect(app.getByRole("button", { name: "Zwei übereinander" })).toHaveAttribute("aria-pressed", "true");
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Bleibt");
    await expect(tile(app, 2).locator(".session-top-title")).toHaveText("Aufgabe Geht");
    await hub.api(`/api/sessions/${gone}/stop`, { body: {} });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${gone}`)).body.status === "stopped", "stopped");
    expect((await hub.api(`/api/sessions/${gone}`, { method: "DELETE", body: {} })).status).toBeLessThan(300);
    await app.reload();
    await expect(tile(app, 2).locator("[data-testid=tile-missing]")).toContainText("gibt es nicht mehr");
    await tile(app, 2).getByRole("button", { name: "Kachel schließen" }).last().click();
    // Fixiert: leerer Slot bleibt, Raster 2h bleibt.
    await expect(app.locator(".tile")).toHaveCount(2);
    await expect(tile(app, 2).locator(".tile-empty")).toContainText("frei");
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Bleibt");
  });

  test("2560 px: volle Breite, mit eingeklappter Liste ≥ 90 % für die Kacheln (AC-P18-1)", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Breit" });
    await card(app, "Aufgabe Breit").click();
    const split = await app.locator(".split").boundingBox();
    expect(split!.width).toBeGreaterThan(2560 * 0.95);
    await app.getByRole("button", { name: "Liste einklappen" }).click();
    await expect(app.locator(".split-list .dashboard")).toBeHidden();
    await expect(app.getByRole("navigation", { name: "Sidebar", exact: true })).toBeVisible();
    const grid = await app.locator(".tile-grid").boundingBox();
    expect(grid!.width).toBeGreaterThanOrEqual(2560 * 0.9);
    // One tile: the chat keeps a readable line length instead of 2,500 px lines.
    const row = await tile(app, 1).locator(".topbar").boundingBox();
    expect(row!.width).toBeLessThanOrEqual(1300);
    await app.reload();
    await expect(app.locator(".split-list .dashboard")).toBeHidden();
    await expect(app.getByRole("navigation", { name: "Sidebar", exact: true })).toBeVisible();
    await app.getByRole("button", { name: "Liste ausklappen" }).click();
    await expect(app.locator(".split-list")).toBeVisible();
  });

  test("unter 700 px gibt es keine Kacheln (Smartphone)", async ({ app, hub }) => {
    await app.setViewportSize({ width: 699, height: 900 });
    const id = await hub.createSession({ adapter: "opencode", prompt: "Schmal" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".session-top-title")).toHaveText("Schmal");
    await expect(app.locator(".tile-workspace")).toHaveCount(0);
  });

  test("Archivieren aus der Kachel heraus leert die Kachel; die Karte verschwindet", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Adé" });
    await card(app, "Aufgabe Adé").click();
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Adé");
    await tile(app, 1).getByLabel("Weitere Aktionen").click();
    await tile(app, 1).locator(".session-menu").getByRole("button", { name: "Archivieren" }).click();
    await expect(tile(app, 1).locator(".tile-empty")).toContainText("Kachel 1 ist frei");
    await expect(app.locator(".split-list .session-card").filter({ hasText: "Aufgabe Adé" })).toHaveCount(0);
  });

  test("Von einem anderen Gerät archiviert (Handy): die Kachel räumt sich selbst ab", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Fernarchiv" });
    await card(app, "Aufgabe Fernarchiv").click();
    await expect(tile(app, 1).locator(".session-top-title")).toHaveText("Aufgabe Fernarchiv");
    // Archivierung passiert außerhalb dieses Fensters — der 3-s-Poll der
    // Ansicht meldet den Übergang und die Kachel gibt die Session frei.
    await hub.api(`/api/sessions/${id}/archive`, { body: { archived: true } });
    await expect(tile(app, 1).locator(".tile-empty")).toContainText("Kachel 1 ist frei");
  });
});

test.describe("Desktop-Workspace: Kacheln ohne Fokus (EPIC-P18 T18.6)", () => {
  test.use({ viewport: { width: 2560, height: 1440 }, hubOptions: { dummyAutoStop: 220 } });

  test("eine Kachel ohne Fokus zeigt nur die neuesten Zeilen und sagt es; Fokus holt alle zurück", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy" });
    await hub.until(async () => (await hub.events(id)).length >= 200, "200 events");
    await hub.createSession({ adapter: "opencode", prompt: "Aufgabe Nachbar" });
    const cardOf = (text: string) => app.locator(".split-list .session-card").filter({ hasText: text }).locator(".session-open");
    await app.evaluate(() => localStorage.setItem("ancientvoid.filter", "debuggen"));
    await app.reload();
    await app.locator(".split-list .session-card").first().waitFor();
    await app.locator(".split-list .session-card").filter({ hasNotText: "Aufgabe Nachbar" }).locator(".session-open").click();
    await app.getByRole("button", { name: "Zwei nebeneinander" }).click();
    await cardOf("Aufgabe Nachbar").click({ modifiers: ["Control"] });
    const first = app.locator('.tile[data-tile="1"]');
    await expect(first.locator("[data-testid=older-hidden]")).toContainText("ältere Einträge");
    await expect(first.locator(".event")).toHaveCount(150);
    await first.locator(".session-top-title").click();
    await expect(first.locator("[data-testid=older-hidden]")).toHaveCount(0);
    expect(await first.locator(".event").count()).toBeGreaterThan(150);
  });
});

test("Kachelleiste lässt sich dauerhaft einklappen @desktop", async ({ app }) => {
  await app.setViewportSize({ width: 1920, height: 1080 });
  const button = app.getByTestId("toggle-layout");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await button.click();
  await expect(app.locator(".tile-layout-btn").first()).toBeHidden();
  await app.reload();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.press("Enter");
  await expect(app.locator(".tile-layout-btn").first()).toBeVisible();
});
