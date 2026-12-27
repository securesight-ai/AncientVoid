import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";

/**
 * Nutzerfund 23.12.2026: „Keine Verbindung“ erschien, obwohl sie stand, und ein Tipp darauf bewirkte nichts.
 * Ein Zustand für alle Anzeigen: kurzer Aussetzer still, längerer mit Stand, Tipp verbindet neu.
 */
test.describe("Verbindung zum Hub", () => {
  const badge = (app: Page) => app.getByTestId("badge-refresh");
  const top = async (app: Page) => (await app.locator(".session-card").first().boundingBox())!.y;
  // Browser-Code als String: das e2e-tsconfig hat keine DOM-Typen.
  const watch = `
    window.__alarms = 0;
    new MutationObserver(() => {
      if (document.querySelector("[data-testid=badge-refresh], [data-testid=load-error], .toast.warning")) window.__alarms += 1;
    }).observe(document.body, { childList: true, subtree: true });
  `;

  test("Hub kurz weg: kein Fehlalarm @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Kurz weg" });
    await expect(app.locator(".session-card")).toHaveCount(1);
    await app.evaluate(watch);
    let failed = 0;
    app.on("requestfailed", (req) => {
      if (req.url().includes("/api/fleet")) failed += 1;
    });
    // Genau ein Abruf der Übersicht scheitert, der nächste kommt wieder durch.
    await app.route("**/api/fleet", (route) => route.abort(), { times: 1 });
    await expect.poll(() => failed).toBe(1);
    await app.waitForResponse((res) => res.url().endsWith("/api/fleet") && res.ok());
    await app.waitForResponse((res) => res.url().endsWith("/api/fleet") && res.ok());
    expect(await app.evaluate("window.__alarms")).toBe(0);
  });

  test("Hub länger weg: getrennt mit Stand, Tipp zeigt den Versuch und verbindet ohne Neuladen @desktop", async ({ app, hub }) => {
    await hub.createSession({ adapter: "opencode", prompt: "Länger weg" });
    await expect(app.locator(".session-card")).toHaveCount(1);
    await expect(app.locator(".session-card")).toContainText("Länger weg");
    const before = await top(app);
    await app.evaluate("window.__sameDocument = true");

    await hub.kill("SIGKILL");
    await expect(badge(app)).toContainText("Getrennt", { timeout: 15_000 });
    await expect(badge(app)).toContainText(/Daten vom .*\d{2}:\d{2}/);
    await expect(app.getByTestId("hub-dot")).toHaveClass(/closed/);
    expect((await badge(app).boundingBox())!.height).toBeGreaterThanOrEqual(30);
    expect(await top(app)).toBe(before);

    // Noch immer kein Hub: der Versuch ist zu sehen und endet ehrlich.
    await badge(app).click();
    await expect(badge(app)).toHaveAttribute("aria-busy", "true");
    await expect(badge(app).locator(".conn-spinner")).toBeVisible();
    await expect(badge(app)).toHaveAttribute("aria-busy", "false");
    await expect(badge(app)).toContainText("Getrennt");

    // Die Nyx-Details sagen dasselbe und bieten denselben Weg.
    await app.locator(".nyx-button").click();
    await expect(app.getByTestId("nyx-reconnect")).toContainText("Getrennt");
    await app.keyboard.press("Escape");

    // Langsame Leitung, damit der Tipp vor dem nächsten Takt der App gewinnt.
    await app.route("**/api/{fleet,approvals}*", async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    await hub.restart();
    await badge(app).click();
    await expect(badge(app)).toContainText("Verbinde neu");
    await expect(app.getByTestId("hub-dot")).toHaveClass(/reconnecting/);
    await expect(badge(app)).toHaveCount(0);
    await expect(app.getByTestId("hub-dot")).toHaveClass(/live/);
    expect(await app.evaluate("window.__sameDocument")).toBe(true);
    expect(await top(app)).toBe(before);
  });

  // In der Session ist überall Text: der Hinweis hat dort einen eigenen, immer freien Platz neben den Reitern.
  const sizes = [[412, 839], [390, 844], [360, 740], [320, 640], [740, 360], [800, 1100]] as const;
  // Verdeckt = der Hinweis schneidet eine Textzeile oder nimmt einem Bedienelement die Mitte. Der Hinweis wird zum
  // Prüfen kurz ausgeblendet: nur was dann an der Stelle wirklich obenauf liegt, zählt.
  const probe = `(() => {
    const badge = document.querySelector("[data-testid=badge-refresh]");
    const b = badge.getBoundingClientRect();
    const own = badge.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
    const cut = (r) => r.width > 1 && r.height > 1 && r.left < b.right - 0.5 && r.right > b.left + 0.5 && r.top < b.bottom - 0.5 && r.bottom > b.top + 0.5;
    const hidden = [];
    let texts = 0;
    badge.style.visibility = "hidden";
    const onTop = (el, r) => { const x = (Math.max(r.left, b.left) + Math.min(r.right, b.right)) / 2, y = (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2; const hit = document.elementFromPoint(x, y); return hit && (el === hit || el.contains(hit) || hit.contains(el)); };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim() || badge.contains(n) || n.parentElement.getBoundingClientRect().width <= 1) continue; // nur für Screenreader
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) { texts += 1; if (cut(r) && onTop(n.parentElement, r)) hidden.push(n.data.trim().slice(0, 40)); }
    }
    for (const c of document.querySelectorAll("button, a, summary, select, textarea")) {
      const r = c.getBoundingClientRect();
      if (!badge.contains(c) && cut(r) && onTop(c, r)) hidden.push("Bedienelement " + (c.getAttribute("aria-label") || c.textContent).trim().slice(0, 40));
    }
    badge.style.visibility = "";
    const inside = [...badge.querySelectorAll(".conn-retry-short > *")].filter((e) => e.offsetParent).every((e) => { const r = e.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom; });
    return { box: [b.left, b.top, b.width, b.height].map(Math.round), own, texts, inside, inView: b.left >= 0 && b.right <= innerWidth, hidden };
  })()`;
  const layout = `JSON.stringify([".session-topbar", ".subtabs-wrap", ".subtabs-wrap button:last-of-type", ".tail-scroll", ".event", ".dock-stack"].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height].map(Math.round); }))`;

  for (const [width, height] of sizes)
    test(`Session ${width}×${height}: der Hinweis verdeckt keinen Text und verschiebt nichts`, async ({ app, hub }) => {
      await app.setViewportSize({ width, height });
      const id = await hub.createSession({ adapter: "claude", prompt: "Erzähl kurz was. " + "Ein langer Satz für den Verlauf. ".repeat(60) });
      await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "Antwort", 20_000);
      await app.goto(`${hub.origin}/#/sessions/${id}`);
      await expect(app.locator(".event.assistant").first()).toBeVisible();
      await app.waitForTimeout(1500);
      const before = await app.evaluate(layout);
      await hub.kill("SIGKILL");
      await expect(badge(app)).toContainText("Getrennt", { timeout: 30_000 });
      expect(await app.evaluate(layout)).toBe(before);
      for (const y of [0, 60, 150, 300, 600, 1200]) {
        await app.evaluate(`document.querySelector(".tail-scroll").scrollTop = ${y}`);
        const seen = (await app.evaluate(probe)) as { texts: number; own: boolean; inside: boolean; inView: boolean; hidden: string[]; box: number[] };
        expect(seen.texts).toBeGreaterThan(5);
        expect(seen).toMatchObject({ own: true, inside: true, inView: true, hidden: [] });
      }
    });

  test("Freigabe in der Liste entschieden: auch die Karte der Übersicht bietet sie sofort nicht mehr an @desktop", async ({ app, hub }, info) => {
    test.skip(info.project.name !== "desktop", "Liste und Karten stehen nur in der geteilten Ansicht nebeneinander");
    for (const prompt of ["Bitte WERKZEUG ausführen", "Noch einmal WERKZEUG ausführen"]) await hub.createSession({ adapter: "claude", prompt });
    await hub.until(async () => (await hub.api<unknown[]>("/api/approvals?status=pending")).body.length === 2, "zwei Freigaben");
    await app.goto(`${hub.origin}/#/freigaben`);
    await expect(app.locator(".card-decision")).toHaveCount(2);
    await expect(app.locator(".approval-card .approval-actions")).toHaveCount(2);
    const ms = await app.evaluate(`new Promise((done) => {
      const t0 = performance.now();
      const look = () => (document.querySelectorAll(".card-decision").length < 2 && document.querySelectorAll(".approval-card .approval-actions").length < 2 ? done(performance.now() - t0) : requestAnimationFrame(look));
      document.querySelector(".approval-card .approval-actions button").click();
      look();
    })`);
    // Der Takt der Übersicht ist 3 s; darunter bleibt es nur, wenn die Entscheidung selbst nachlädt.
    if (process.env.AV_MESSEN) console.log("Entscheidung bis Karte und Liste:", Math.round(ms as number), "ms");
    expect(ms as number).toBeLessThan(1000);
  });
});
