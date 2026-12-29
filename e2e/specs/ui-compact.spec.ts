import { test, expect, enableProductDepth3d } from "../support/fixtures.ts";

import { standIn } from "../support/stand-in.ts";

test.use({ hubOptions: { playerCommand: standIn("cliamp") } });

test("Werkzeuge bleiben auf schmalen und breiten Displays bedienbar @desktop", async ({ app, hub }, info) => {
  await enableProductDepth3d(app);
  const id = await hub.createSession({ adapter: "dummy", prompt: "Layout prüfen" });
  for (const [page, selector] of [
    ["automationen", ".automations-pane"],
    ["swarms", ".swarms-pane"],
    ["fabric", ".fabric-pane"],
    ["analyse", ".media-page"],
    ["medien", ".media-player"],
    [`sessions/${id}`, ".head"],
  ] as const) {
    await app.goto(`${hub.origin}/#/${page}`);
    const panel = app.locator(selector).first();
    await expect(panel).toBeVisible();
    if (page === "automationen") await panel.getByRole("button", { name: "Neue Automation" }).click();
    await expect.poll(() => panel.evaluate(el => el.scrollWidth - el.clientWidth), { message: page }).toBeLessThanOrEqual(1);
    if (selector === ".head") {
      // ADR-0185: der ruhende Kopf ist eine einzige Zeile.
      expect(await panel.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(72);
    }
    await app.screenshot({ path: info.outputPath(selector.slice(1) + ".png"), animations: "disabled" });
  }
});
