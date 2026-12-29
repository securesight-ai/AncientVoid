import { test, expect } from "../support/fixtures.ts";

test("Glocke bündelt Wiederholungen und zeigt Neu bis zum nächsten Öffnen @desktop", async ({ app }) => {
  const error = (id: number, title: string) => ({
    id, kind: "mainsync.failed", level: "error", sessionId: "s",
    createdAt: new Date(Date.now() - (24 - id) * 60000).toISOString(),
    title, detail: "Fetch von origin/main gescheitert",
  });
  const items = [error(1, "alpha · Main-Sync gescheitert")];
  await app.route("**/api/notifications?*", route => route.fulfill({ json: { lastId: items.length, items } }));
  await app.reload();
  const bell = app.getByRole("button", { name: "Benachrichtigungen (1 neu)" }).first();
  await bell.click();
  const panel = app.locator(".notif-panel");
  await expect(panel.locator(".notif-new")).toHaveCount(1);
  await panel.locator(".notif-panel-head").getByRole("button", { name: "Meldung schließen" }).click();
  for (let id = 2; id <= 24; id++) items.unshift(error(id, "voidz · Main-Sync gescheitert"));
  await app.reload();
  await bell.click();
  await expect(panel.locator(".notif-item")).toHaveCount(2);
  await expect(panel.locator(".notif-new")).toHaveCount(1);
  await expect(panel.locator(".notif-repeat")).toContainText("23×");
  if (process.env.CHAT_SHOT) await panel.screenshot({ path: process.env.CHAT_SHOT + "/Glocke-" + test.info().project.name + ".png" });
  await panel.getByRole("button", { name: "Neu · 1" }).click();
  await expect(panel.locator(".notif-item")).toHaveCount(1);
  await expect(panel.locator(".notif-item")).toContainText("voidz");
  await app.reload();
  await app.getByRole("button", { name: "Benachrichtigungen", exact: true }).first().click();
  await panel.getByRole("button", { name: "Neu · 0" }).click();
  await expect(panel).toContainText("Keine neuen Meldungen");
});
