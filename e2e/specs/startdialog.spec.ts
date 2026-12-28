import { test, expect } from "../support/fixtures.ts";

test("Startdialog bündelt Entwürfe und sichert beim Schließen @desktop", async ({ app, hub }) => {
  await app.goto(hub.origin + "/#/neu");
  const field = app.locator(".new-session-form textarea").first();
  await expect(field).toBeVisible();
  const key = "ancientvoid.newSession.prompt";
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
    return { p95: times.sort((a,b) => a-b)[28], sync: localStorage.getItem(key) === input.value };
  }, key);
  console.log(result);
  expect(result.sync).toBe(false);
  await app.evaluate(() => { location.hash = "/"; });
  await expect(field).toHaveCount(0);
  await expect.poll(() => app.evaluate((k) => localStorage.getItem(k)?.length, key)).toBe(10031);
});
