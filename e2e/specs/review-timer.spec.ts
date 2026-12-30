import { SESSION_REVIEW_TIMER } from "@ancientvoid/contracts";
import { test, expect, sessionTab } from "../support/fixtures.ts";

/** ADR-0194: Folgefragen als Knöpfe in der Profi-Ansicht; am Review-Angebot läuft der Timer des Hubs, jede Eingabe hält ihn an. */
test.describe("Review-Timer und Folgefragen-Knöpfe", () => {
  test("Angebot zeigt die Restzeit, ein anderer Knopf schickt seinen Text und hält den Timer an @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "REVIEWANGEBOT Änderung fertig" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "system" && e.payload.kind === SESSION_REVIEW_TIMER && e.payload.state === "armed"), "Timer gestellt");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");

    const chips = app.getByTestId("follow-up-chips");
    await expect(chips).toBeVisible();
    await expect(chips.getByTestId("review-countdown")).toHaveText(/läuft in [45]:\d\d von selbst/);
    await expect(app.locator(".quick-confirm").filter({ hasText: "Ja" }).getByRole("button", { name: "Ja", exact: true })).toHaveCount(0);

    await chips.getByRole("button", { name: /PR öffnen/ }).click();
    await expect(app.locator(".tail-scroll .event.own").getByText("Soll ich den PR öffnen?")).toBeVisible();
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "system" && e.payload.kind === SESSION_REVIEW_TIMER && e.payload.state === "cancelled" && e.payload.reason === "human_input"), "Timer angehalten");
  });
});
