import { loadavg } from "node:os";
import { test, expect } from "../support/fixtures.ts";

test("Startdialog bündelt Entwürfe und sichert beim Schließen @desktop", async ({ app, hub, browser }) => {
  await app.goto(hub.origin + "/#/neu");
  const field = app.locator(".new-session-form textarea").first();
  await expect(field).toBeVisible();
  const key = "ancientvoid.newSession.prompt";
  const before = loadavg()[0]!;
  const result = await field.evaluate(async (element, key) => {
    const input = element as HTMLTextAreaElement;
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const times = [];
    input.value = "a".repeat(10000);
    for (let i = 0; i < 30; i++) {
      const start = performance.now();
      input.value += "b";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await frame();
      times.push(performance.now() - start);
    }
    input.value += "!";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return { p95: times.sort((a, b) => a - b)[28]!, sync: localStorage.getItem(key) === input.value };
  }, key);
  const after = loadavg()[0]!;
  console.log({ ...result, before, after, chromium: browser.version() });
  expect(result.sync).toBe(false);
  await app.evaluate(() => { location.hash = "/"; });
  await expect(field).toHaveCount(0);
  const expected = "a".repeat(10_000) + "b".repeat(30) + "!";
  await expect.poll(() => app.evaluate((k) => localStorage.getItem(k), key)).toBe(expected);
  await app.goto(hub.origin + "/#/neu");
  await expect(field).toHaveValue(expected);

  // Die 50-ms-Abnahme setzt einen ruhigen Prüfstand voraus (AC-P129-1).
  if (process.env.P129_K2 === "1") {
    expect(Math.max(before, after), "Last während der Eingabemessung").toBeLessThan(2);
    expect(result.p95).toBeLessThan(50);
  }
});
