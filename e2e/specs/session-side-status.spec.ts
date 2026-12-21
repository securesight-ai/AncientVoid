import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P100 T100.5 (AC-P100-1, AC-P100-4, AC-P100-7): ein registrierter Hintergrundjob zeigt „Background Task“
 * neben dem Hauptstatus; ab zwei Stories ist die Sektion „Nebenläufe“ zugeklappt und listet beim Aufklappen die Labels.
 */
test.describe("Session-Nebenstatus", () => {
  test("zwei Hintergrundjobs: eine Marke, Sektion zugeklappt, aufgeklappt mit Labels", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Nebenstatus zeigen" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    for (const [jobId, label] of [["build", "Build läuft"], ["watch", "Datei-Beobachter"]] as const) {
      const ack = await hub.api(`/api/sessions/${id}/activity`, { method: "POST", body: { id: jobId, kind: "job", state: "running", label } });
      expect(ack.status).toBe(200);
    }
    await hub.until(async () => {
      const body = (await hub.api<{ sideStatus?: { kinds: string[] } }>(`/api/sessions/${id}`)).body;
      return body.sideStatus?.kinds.includes("background") === true;
    }, "Nebenstatus background im Hub");

    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const marks = app.locator(".session-top-titlerow [data-side]");
    await expect(marks).toHaveCount(1);
    await expect(marks.first()).toContainText("Background Task");
    await expect(marks.first()).toContainText("×2");

    const section = app.getByTestId("side-stories");
    await expect(section).toBeVisible();
    await expect(section.locator("ul")).toBeHidden();
    await section.locator("summary").click();
    await expect(section.locator("li")).toHaveCount(2);
    await expect(section).toContainText("Build läuft");
    await expect(section).toContainText("Datei-Beobachter");
  });

  test("ohne Nebenlauf erscheint weder Marke noch Sektion", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Ruhig" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.getByTestId("side-stories")).toHaveCount(0);
    await expect(app.getByTestId("side-marks")).toHaveCount(0);
  });
});
