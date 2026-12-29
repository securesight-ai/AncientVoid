import { expect, test } from "../support/fixtures.ts";

/**
 * ADR-0180: Der Chat zeigt die To-do-Liste als eine Zeile zum Aufklappen und erkennt Gespräche am Projekt, nicht am
 * Harness. Der ACP-Stand-in meldet auf „PLAN“ drei Schritte, einer davon läuft.
 */
test.describe("Chat: To-do-Liste", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "acp" } } });

  test("eine Zeile mit Fortschritt, aufklappbar; die Antwort nennt keine Vorgaben @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("Bitte PLAN");
    await app.locator(".chat-send").click();
    const plan = app.getByTestId("chat-plan");
    await expect(plan).toContainText("1 von 3 erledigt");
    await expect(plan).toContainText("Gerade: Ändern");
    await expect(plan.locator("li").first()).toBeHidden();
    await plan.locator("summary").click();
    await expect(plan.locator("li")).toHaveText([/Lesen/, /Ändern/, /Testen/]);
    await expect(plan.locator("li").last()).toBeVisible();
    await expect(app.locator(".chat-question-text")).toHaveText("Bitte PLAN");
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-chat-todo.png` });
  });
});
