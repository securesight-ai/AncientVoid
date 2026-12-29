import { test, expect, sessionTab } from "../support/fixtures.ts";

/**
 * ADR-0181: Die Leiste mit der To-do-Liste bleibt stehen. Auf der Karte kommt sie vom Hub und nicht aus dem Speicher des
 * Geräts; in der Session bleibt sie offen, wie der Mensch sie zuletzt gelassen hat — auch über Zugende und Neuladen.
 * Der ACP-Stand-in meldet auf „PLAN“ drei Schritte, einer davon läuft.
 */
test.describe("To-do-Leiste klappt nicht von selbst zu", () => {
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

  test("in der Session bleibt die Liste offen: über Zugende, nächste Nachricht und Neuladen", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte PLAN" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    const kopf = app.locator(".run-summary").first();
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    await kopf.click();
    await expect(kopf).toHaveAttribute("aria-expanded", "true");
    await app.getByPlaceholder("Antworten…").fill("Bitte PLAN weiter");
    await app.getByRole("button", { name: "Senden" }).click();
    await hub.until(async () => (await hub.events(id)).filter((e) => e.payload?.kind === "session.turn_end").length >= 2, "zweiter Zug fertig");
    await expect(kopf).toHaveAttribute("aria-expanded", "true");
    await app.reload();
    await expect(app.locator(".run-summary").first()).toHaveAttribute("aria-expanded", "true");
  });
});
