import { test, expect, sessionTab, openHead } from "../support/fixtures.ts";

/**
 * ADR-0181, ADR-0185: Der Stand der To-do-Liste bleibt stehen. Auf der Karte kommt er vom Hub und nicht aus dem Speicher
 * des Geräts; in der Session trägt ihn der Ring im Kopf — auch über Zugende und Neuladen.
 * Der ACP-Stand-in meldet auf „PLAN“ drei Schritte, einer davon läuft.
 */
test.describe("Der Stand der To-do-Liste bleibt stehen", () => {
  test("Karte zeigt Stand und laufenden Punkt auch nach dem Zug, ohne dass die Session je geöffnet war @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte PLAN" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    // Vor dem Zugende hat der Hub nach den offenen Punkten gefragt; das OK des Agenten ist keine Nachricht.
    const events = await hub.events(id);
    expect(events.filter((e) => e.payload?.kind === "session.plan_reminder").map((e) => e.payload.reason)).toEqual(["turn_end"]);
    expect(events.filter((e) => e.type === "assistant").map((e) => e.payload.text)).not.toContain("OK");
    await app.goto(`${hub.origin}/#/`);
    const plan = app.locator(".session-card").filter({ hasText: "PLAN" }).first().locator(".card-plan");
    await expect(plan).toContainText("1/3");
    await expect(plan).toContainText("Ändern");
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-karte.png` });
  });

  test("in der Session trägt der Kopf den Stand: über Zugende, nächste Nachricht und Neuladen", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte PLAN" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const head = app.locator(".head");
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    await expect(head).toHaveAttribute("style", /--p: 33/);
    await expect(app.locator(".head-live-text")).toHaveText("Bereit, noch 2 offen");
    await app.getByPlaceholder("Antworten…").fill("Bitte PLAN weiter");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).filter((e) => e.payload?.kind === "session.turn_end").length >= 2, "zweiter Zug fertig");
    await expect(head).toHaveAttribute("style", /--p: 33/);
    await app.reload();
    await expect(head).toHaveAttribute("style", /--p: 33/);
    const plan = (await openHead(app)).getByTestId("session-plan");
    await expect(plan).toContainText("1 erledigt");
    await expect(plan.locator("li.is-now")).toHaveText("Ändern");
  });
});
