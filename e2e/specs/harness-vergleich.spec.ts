import { gzipSync } from "node:zlib";
import { test, expect } from "../support/fixtures.ts";

test.use({ hubOptions: { maki: true } });
test("Harness-Vergleich speichert nur gültige Läufe und verändert die Rangfolge @desktop", async ({ app, hub }) => {
  await app.goto(hub.origin + "/#/statistik/evaluation");
  const tab = app.getByRole("button", { name: "Harnesses", exact: true });
  await tab.click();
  const panel = app.locator(".harness-comparison");
  const field = panel.locator('input[type="file"]');
  const csv = `harness,model,effort,benchmark,task,verdict,cost_usd,agent_s,harness_version,attempt
a,M,high,B,one,pass,3,2,v1,1
b,M,high,B,one,fail,1,1,v1,1`;
  await field.setInputFiles({ name: "trials.csv.gz", mimeType: "application/gzip", buffer: gzipSync(csv) });
  await expect(panel.locator("tbody tr").first()).toContainText("a · v1");
  await panel.locator('input[type="range"]').first().fill("0");
  await expect(panel.locator("tbody tr").first()).toContainText("b · v1");
  await field.setInputFiles({ name: "broken.csv", mimeType: "text/csv", buffer: Buffer.from("x") });
  await expect(panel.getByRole("alert")).toBeVisible();
  await app.reload();
  await tab.click();
  await expect(panel.locator("tbody tr")).toHaveCount(2);
});

test("P129: Auswahl an den Startdialog übergeben und manuell ändern @desktop", async ({ app, hub }) => {
  await app.goto(hub.origin + "/#/statistik/evaluation");
  await app.getByRole("button", { name: "Harnesses", exact: true }).click();
  const csv = `harness,model,effort,benchmark,task,verdict,cost_usd,agent_s,harness_version,attempt
maki,lokal/glm-5.3,default,bugfix,one,pass,1,1,v1,1
maki,lokal/klein,default,bugfix,one,fail,2,2,v1,1`;
  const panel = app.locator(".harness-comparison");
  await panel.locator('input[type="file"]').setInputFiles({ name: "trials.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await panel.getByRole("button", { name: "Übernehmen" }).first().click();
  const form = app.locator(".new-session-form");
  await expect(form.getByRole("combobox", { name: "Adapter", exact: true })).toHaveValue("maki");
  const model = form.getByRole("combobox", { name: "Modell", exact: true });
  await expect(model).toHaveValue("lokal/glm-5.3");
  await model.selectOption("lokal/klein");
  await expect(model).toHaveValue("lokal/klein");
});
