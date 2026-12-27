import { test, expect, enableProductDepth3d, hostedRunner, sessionTab } from "../support/fixtures.ts";

test.describe("3D-Tiefe", () => {
  test("Mehr öffnet ohne Zoom und ohne zweiten 3D-Schalter", async ({ app }) => {
    await enableProductDepth3d(app);
    await app.getByRole("button", { name: "Mehr", exact: true }).click();
    const sheet = app.getByRole("dialog", { name: "Mehr" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "3D-Tiefe" })).toHaveCount(0);
    await expect(sheet).toHaveCSS("transform", "none");
    await expect(app.locator("#app > .app-page")).toHaveCSS("transform", "none");
    // Tiefe ohne Zoom: das Blatt steigt kurz auf, die Hinterlegung defokussiert.
    await expect(sheet).toHaveCSS("animation-name", "depth3d-rise");
    await expect(app.locator(".ui-sheet-backdrop")).toHaveCSS("backdrop-filter", /blur\(16px\)/);

    // Aus heißt flach: kein Aufstieg, keine Unschärfe (AC-P86-1, zweiter Satz).
    await app.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await app.evaluate(() => localStorage.setItem("ancientvoid.depth3d", "0"));
    await app.reload();
    await expect(app.locator("html")).toHaveAttribute("data-ctx-3d", "off");
    await app.getByRole("button", { name: "Mehr", exact: true }).click();
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS("animation-name", "none");
    await expect(sheet).toHaveCSS("transform", "none");
    await expect(app.locator(".ui-sheet-backdrop")).toHaveCSS("backdrop-filter", "none");
  });

  test("T86.4: Session-Ansicht fliegt beim Öffnen ein; Karten kommen dem Druck entgegen", async ({ app, hub }) => {
    await enableProductDepth3d(app);
    await hub.createSession({ adapter: "opencode", prompt: "Tiefenflug" });
    const card = app.locator(".session-card").filter({ hasText: "Tiefenflug" });
    await expect(card).toBeVisible();
    // Tiefe an: die Karte trägt die Lichtkante (ihre Regel steht bei ihr, 02-layout.css).
    await expect(card).toHaveCSS("background-image", /linear-gradient/);

    // Press-Tiefe (Dock-Taste): gehaltener Druck hebt, Loslassen federt zurück.
    const mehr = app.getByRole("button", { name: "Mehr", exact: true });
    await mehr.hover();
    await app.mouse.down();
    await expect(mehr).toHaveCSS("transform", /matrix/);
    await app.mouse.up();
    await expect(mehr).toHaveCSS("transform", "none");
    await app.keyboard.press("Escape");

    // Press-Tiefe (Karte): gehaltener Druck hebt die Karte.
    await card.hover();
    await app.mouse.down();
    await expect(card).toHaveCSS("transform", /matrix/);
    // Loslassen = Öffnen: die Session-Ansicht fliegt als Fenster aus der Tiefe.
    await app.mouse.up();
    const view = app.locator("#app > .session-live");
    await expect(view).toBeVisible();
    await expect(view).toHaveCSS("animation-name", "depth3d-enter");
    // Einmal-Flug, kein Dauer-Transform: danach natürliche Position.
    await expect(view).toHaveCSS("transform", "none");
  });

  test("3D nur in Einstellungen, standardmäßig an, Auswahl bleibt erhalten @desktop", async ({ app }) => {
    await app.setViewportSize({ width: 1280, height: 800 });
    await enableProductDepth3d(app);
    await expect(app.locator('[data-sidebar-id="depth3d"]')).toHaveCount(0);
    await app.getByRole("button", { name: "Einstellungen", exact: true }).click();
    const toggle = app.getByRole("switch", { name: "3D-Tiefe", exact: true });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await app.reload();
    await expect(app.locator("html")).toHaveAttribute("data-ctx-3d", "off");
    await toggle.click();
    await expect(app.locator("html")).toHaveAttribute("data-ctx-3d", "on");
  });
});

/** EPIC-P86 T86.4b / AC-P86-4: Session-Tail bei 30 ev/s mit 3D an bleibt unter 200 ms. */
test.describe("P86 K2 mit 3D an", () => {
  test.skip(hostedRunner, "BUG-0163: Frame-Budget-Messlatte misst lokale Hardware");
  test.use({ hubOptions: { dummyAutoStop: 0, dummyEventsPerSecond: 30 } });
  test("30 Events/s mit Produkt-3D ohne Frame-Lag über 200 ms @desktop", async ({ app, hub }, info) => {
    await enableProductDepth3d(app);
    await expect.poll(() => app.evaluate(() => document.documentElement.getAttribute("data-ctx-3d"))).toBe("on");
    const id = await hub.createSession({ adapter: "dummy", prompt: "P86 K2 3D an" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".tail-scroll")).toBeVisible();
    await sessionTab(app, "Verlauf");
    await expect(app.getByTestId("hide-large-results")).toHaveAttribute("aria-pressed", "false");
    await app.evaluate(() => {
      const times: Record<string, number> = {};
      (window as unknown as { k2Rendered: Record<string, number> }).k2Rendered = times;
      const root = document.querySelector(".tail-scroll")!;
      let scheduled = false;
      new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          const now = Date.now();
          root.querySelectorAll<HTMLElement>(".event[data-seq]").forEach((node) => {
            times[node.dataset.seq!] ??= now;
          });
        });
      }).observe(root, { childList: true, subtree: true });
    });
    const rounds: { renderMax: number; renderP95: number; rendered: number; events: number }[] = [];
    for (let round = 0; round < 3; round++) {
      const before = (await hub.events(id)).length;
      const measurementStart = Date.now();
      await app.evaluate(
        async () =>
          new Promise<void>((resolve) => {
            const start = performance.now();
            const tick = (now: number) => {
              if (now - start >= 2100) resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
      );
      const events = (await hub.events(id)).length - before;
      const renderedAt = await app.evaluate(() => (window as unknown as { k2Rendered: Record<string, number> }).k2Rendered);
      const journal = (await hub.api<{ seq: number; ts: string }[]>(`/api/sessions/${id}/events?limit=2000`)).body;
      const lags = journal
        .filter((e) => Date.parse(e.ts) >= measurementStart && renderedAt[e.seq] !== undefined)
        .map((e) => renderedAt[e.seq]! - Date.parse(e.ts))
        .sort((a, b) => a - b);
      expect(lags.length).toBeGreaterThanOrEqual(45);
      const result = { renderMax: Math.max(...lags), renderP95: lags[Math.floor(lags.length * 0.95)]!, rendered: lags.length, events };
      rounds.push(result);
      expect(events).toBeGreaterThanOrEqual(45);
      expect(result.renderMax).toBeLessThan(200);
    }
    await hub.api(`/api/sessions/${id}/stop`, { body: {} });
    console.log("P86 K2 3D-on", JSON.stringify(rounds));
    await info.attach("k2-p86-3d.json", {
      body: JSON.stringify({ date: new Date().toISOString(), depth3d: "on", node: process.version, rounds }),
      contentType: "application/json",
    });
  });
});
