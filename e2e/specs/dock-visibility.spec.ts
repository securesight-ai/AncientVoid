import { test, expect } from "../support/fixtures.ts";

/**
 * BUG-0098: Der fixierte Dock ist höhenunbegrenzt — mit viel Steuerung
 * (Konfiguration, Warteschlange, Vorlagen, Eingabe) auf kleinem Screen
 * stehen die obersten Buttons über dem oberen Rand: abgeschnitten statt
 * bedienbar. Der Dock muss selbst scrollen, statt aus dem Bild zu laufen.
 */
test.describe("Dock bleibt bedienbar", () => {
  test("EPIC-P43 T43.3: vier Ziele und die Haupttaste passen bei 412 und 320 px, ohne dass eine Beschriftung umbricht", async ({ app }) => {
    const dock = app.locator(".dock");
    for (const width of [412, 320]) {
      await app.setViewportSize({ width, height: 850 });
      // Nutzerentscheid 21.12.2026: Start · Dateibaum · ＋ · Terminal · Mehr (vorher T103.4: Sessions und Agenten direkt).
      await expect(dock.getByRole("button")).toHaveText(["Start", "Dateibaum", "", "Terminal", "Mehr"]);
      const size = await dock.evaluate((el) => ({ width: el.clientWidth, content: el.scrollWidth }));
      expect(size.content, `${width} px: das Dock scrollt nicht`).toBeLessThanOrEqual(size.width + 1);
      for (const button of await dock.getByRole("button").all()) {
        const bounds = await button.evaluate((el) => {
          const b = el.getBoundingClientRect();
          const label = el.querySelector(".lb")?.getBoundingClientRect();
          return { left: b.left, right: b.right, width: b.width, height: b.height, labelLeft: label?.left ?? b.left, labelRight: label?.right ?? b.right, labelHeight: label?.height ?? 0 };
        });
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.labelLeft).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(bounds.labelRight).toBeLessThanOrEqual(bounds.right + 1);
        // Eine Zeile: keine umbrechende Beschriftung mehr (Design-Review B3).
        expect(bounds.labelHeight).toBeLessThan(20);
      }
    }
    await dock.getByRole("button", { name: "Mehr", exact: true }).click();
    const sheet = app.getByRole("dialog", { name: "Mehr" });
    // EPIC-P104 (#775): „Analyse“ ist ein eigener Eintrag neben „Medien“. Das Blatt folgt der
    // Katalogordnung (Sessions · Agenten · Wissen · System · Konto); Dateibaum und Terminal stehen
    // seit dem 21.12.2026 direkt im Dock und hier nicht noch einmal.
    await expect(sheet.getByRole("heading")).toHaveText(["Sessions", "Agenten", "Wissen", "System", "Konto"]);
    await expect(sheet.getByRole("button")).toHaveText(["Sessions", "Swarms", "Fabric", "Automationen", "Notizen", "Medien", "Analyse", "Entwürfe", "Statistik", "Pentest", "Release-Notes", "Provider-Status", "Am PC eintippen", "Einstellungen"]);
    await sheet.getByRole("button", { name: "Einstellungen" }).click();
    await expect(app).toHaveURL(/#\/einstellungen$/);
    await expect(sheet).toHaveCount(0);
    await expect(dock.getByRole("button", { name: "Mehr", exact: true })).toHaveClass(/active/);
    const page = await app.evaluate(() => ({ width: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(page.content).toBeLessThanOrEqual(page.width + 1);
  });

  test("BUG-0098: ein hoher Dock schneidet keine Buttons ab — er scrollt selbst", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "LANGSAM erste Frage" });
    await app.setViewportSize({ width: 412, height: 350 });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    // BUG-0053: kleiner Viewport klappt die Steuerung automatisch ein —
    // für diesen Test gehört sie aus: Der Dock muss auch ausgeklappt
    // vollständig bedienbar bleiben. Erst sicher warten, dass der Toggle
    // gerendert ist, sonst verpasst count() ihn beim App-Boot.
    const einblenden = app.getByLabel("Steuerung einblenden");
    await expect(einblenden.or(app.getByLabel("Steuerung ausblenden"))).toBeVisible();
    if (await einblenden.count()) {
      await einblenden.click();
    }
    await expect(app.getByPlaceholder("Antworten…")).toBeVisible({ timeout: 15_000 });
    // Fünf vorgemerkte Nachrichten füllen den Dock über die Bildschirmhöhe.
    for (const text of ["Frage eins", "Frage zwei", "Frage drei", "Frage vier", "Frage fünf"]) {
      await app.getByPlaceholder("Antworten…").fill(text);
      await app.getByRole("button", { name: "Vormerken" }).click();
      await expect(app.locator(".queue-list")).toContainText(text);
    }
    await app.getByPlaceholder("Antworten…").fill("");

    const m = await app.evaluate(() => {
      const dock = document.querySelector(".dock-stack") as HTMLElement;
      const r = dock.getBoundingClientRect();
      const toggle = dock.querySelector(".dock-toggle") as HTMLElement | null;
      return {
        dockTop: Math.round(r.top),
        dockHeight: Math.round(r.height),
        viewport: window.innerHeight,
        toggleTop: toggle ? Math.round(toggle.getBoundingClientRect().top) : null,
        dockScrollable: dock.scrollHeight > dock.clientHeight + 1,
      };
    });
    expect(m.dockTop, "Dock-Oberkante muss im Bild liegen (>=0)").toBeGreaterThanOrEqual(0);
    expect(m.dockHeight, "Dock höher als der Bildschirm").toBeLessThanOrEqual(m.viewport + 1);
    expect(m.toggleTop, "der Ein-/Ausklapp-Knopf muss sichtbar sein").toBeGreaterThanOrEqual(0);
  });
});

test("Swarms und Fabric haben verschiedene Zeichen im Dock @desktop", async ({ app }) => {
  await app.setViewportSize({ width: 1440, height: 900 });
  const symbol = (page: string) => app.locator(`[data-sidebar-id="${page}"] .tab-icon path`).getAttribute("d");
  const swarm = await symbol("swarms");
  const fabric = await symbol("fabric");
  expect(swarm).toBeTruthy();
  expect(fabric).toBeTruthy();
  expect(swarm).not.toEqual(fabric);
});

test("Dateibaum und Terminal stehen direkt im Dock (Nutzerentscheid 21.12.2026)", async ({ app }) => {
  const dock = app.locator(".dock");
  const terminal = dock.getByRole("button", { name: "Terminal", exact: true });
  await terminal.click();
  await expect(app).toHaveURL(/#\/terminal$/);
  await expect(terminal).toHaveClass(/active/);
  // Terminal ist ein Dock-Ziel — „Mehr“ hebt es nicht mehr mit hervor.
  await expect(dock.getByRole("button", { name: "Mehr", exact: true })).not.toHaveClass(/active/);
  // Ohne Session: Dateibaum über alle Projekte (früher im globalen „Mehr“).
  await dock.getByRole("button", { name: "Dateibaum", exact: true }).click();
  await expect(app.getByTestId("files-sidebar")).toBeVisible();
});

test("Mehr öffnet Agenten und die Projektgruppe; jede Wahl schließt das Blatt", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "Projektgruppe öffnen" });
  await app.reload();
  const dock = app.locator(".dock");
  const mehr = dock.getByRole("button", { name: "Mehr", exact: true });
  const sheet = app.getByRole("dialog", { name: "Mehr" });
  await mehr.click();
  await sheet.getByRole("button", { name: "Automationen", exact: true }).click();
  await expect(app.getByTestId("automations-pane")).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(mehr).toHaveClass(/active/);
  // Der Picker öffnet als eigenes Blatt — nie über dem Mehr-Blatt; Esc gibt den Fokus an „Mehr“ zurück.
  await mehr.click();
  await sheet.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const picker = app.getByRole("dialog", { name: "Sessions" });
  await expect(picker.getByRole("heading", { name: /alpha/ })).toBeVisible();
  await expect(picker.getByRole("button").first()).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(mehr).toBeFocused();
  await mehr.click();
  await sheet.getByRole("button", { name: "Sessions", exact: true }).click();
  await picker.getByRole("button", { name: /Projektgruppe öffnen/ }).click();
  await expect(app).toHaveURL(new RegExp(`/sessions/${id}$`));
});
