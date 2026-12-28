import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P110 T110.19: die Beobachtung der Nächte steht unter „Automationen“, startet ihr Skript am echten Hub
 * und lässt sich löschen. Ohne Traumlauf am selben Tag endet sie als Fehlschlag.
 */
test.use({ hubOptions: { netzTraum: true } });

test.describe("Netz: Nachtlauf beobachten @desktop", () => {
  test("pausiert angelegt, läuft auf Zuruf, ist löschbar", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/automationen`);
    await expect(app.getByTestId("automation-state").first()).toHaveText("aus");
    await app.getByRole("button", { name: /Netz: Nachtlauf beobachten/ }).first().click();
    await app.getByRole("button", { name: "Jetzt" }).first().click();
    type Liste = { automations: { lastOccurrence: { state: string; outcome?: string } | null }[] };
    // Frischer Hub: noch kein Traumlauf, also ein Befund.
    await expect
      .poll(async () => (await hub.api<Liste>("/api/automations")).body.automations[0]?.lastOccurrence?.outcome, { timeout: 30_000 })
      .toBe("failed");
    const detail = app.getByTestId("automation-detail");
    await detail.getByRole("button", { name: "Löschen …" }).click();
    await detail.getByRole("button", { name: "Endgültig löschen" }).click();
    await expect(app.getByTestId("automation-example")).toBeVisible();
  });
});
