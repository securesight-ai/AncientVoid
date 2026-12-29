import { test, expect } from "../support/fixtures.ts";

// sim/P0062 V2 (Nutzerfund 29.12.2026): das Benachrichtigungs-Panel war auf dem
// Tablet nur ~200 px breit (Breite der Listenspalte) und durfte waagrecht
// rollen. Es muss auf jedem Gerät und bei Zoom ganz im Bild liegen, lesbar
// breit sein und darf keinen waagrechten Rollbalken bekommen.
for (const zoom of ["1", "1.3"]) {
  test(`Benachrichtigungen ohne waagrechten Überlauf, Zoom ${zoom} @tablet @desktop`, async ({ app, hub }) => {
    const sid = await hub.createSession({ adapter: "opencode", prompt: "Bitte KONTINGENT" });
    await hub.createSession({ adapter: "opencode", prompt: "Bitte SERVERFEHLER" });
    await hub.createSession({
      adapter: "opencode",
      prompt: "Kurz mit sehr_langen_wort_ohne_jede_moeglichkeit_zum_umbrechen_damit_es_ueberlaeuft",
    });
    await app.addInitScript((z) => localStorage.setItem("ancientvoid.uiScale", z), zoom);
    await app.goto(`${hub.origin}/#/sessions/${sid}`);
    const bell = app.locator(".notif-bell:visible").first();
    await expect(app.locator(".notif-count:visible").first()).toBeVisible({ timeout: 15000 });
    await bell.click();
    const panel = app.locator(".notif-panel");
    await expect(panel).toBeVisible();
    for (const d of await panel.locator("details.notif-analysis").all()) await d.locator("summary").click();
    const m = await panel.evaluate((p) => {
      const r = p.getBoundingClientRect();
      return {
        vw: innerWidth,
        left: r.left,
        right: r.right,
        width: r.width,
        sw: p.scrollWidth,
        cw: p.clientWidth,
        ox: getComputedStyle(p).overflowX,
      };
    });
    expect(m.ox).toBe("hidden");
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(m.width).toBeGreaterThanOrEqual(Math.min(320, m.vw - 32));
  });
}
