import { test, expect } from "../support/fixtures.ts";

// sim/P0063: bei offenem Benachrichtigungs-Panel verdeckten Fehler-Toasts dessen
// obere Hälfte (Toast-Ebene 200 über Panel-Ebene 60). Dieselben Meldungen stehen
// im Panel — der Stapel verschwindet beim Öffnen und bleibt weg, solange es offen ist.
test("offenes Panel wird von keinem Toast verdeckt @tablet @desktop", async ({ app, hub }, info) => {
  const sid = await hub.createSession({ adapter: "opencode", prompt: "Bitte KONTINGENT" });
  await hub.createSession({ adapter: "opencode", prompt: "Bitte SERVERFEHLER" });
  await app.goto(`${hub.origin}/#/sessions/${sid}`);
  const toasts = app.locator(".toast:visible");
  await expect(toasts.first()).toBeVisible({ timeout: 15000 });

  await app.locator(".notif-bell:visible").first().click();
  const panel = app.locator(".notif-panel");
  await expect(panel).toBeVisible();
  await expect(toasts).toHaveCount(0);
  const headInPanel = await panel.evaluate((p) => {
    const h = p.querySelector(".notif-panel-head")!.getBoundingClientRect();
    const hit = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2);
    return !!hit && p.contains(hit);
  });
  expect(headInPanel).toBe(true);

  // Neue Meldung bei offenem Panel: erscheint in der Liste, nicht als Toast darüber.
  await hub.createSession({ adapter: "opencode", prompt: "Nochmal KONTINGENT" });
  await expect(panel.locator(".notif-item")).toHaveCount(3, { timeout: 15000 });
  await expect(toasts).toHaveCount(0);
  await app.screenshot({ path: `/tmp/sw-shots/toast-panel-${info.project.name}.png` });

  await app.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(toasts).toHaveCount(0);
});
