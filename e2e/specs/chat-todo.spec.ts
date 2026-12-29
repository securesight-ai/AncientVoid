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
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-chat-todo-offen.png` });
    await expect(app.locator(".chat-question-text")).toHaveText("Bitte PLAN");
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Offen sitzt die Zeile an der Eingabe und rollt nicht mit dem Gespräch weg.
    await plan.locator("summary").click();
    await expect(plan).toHaveClass(/is-docked/);
    await app.locator(".chat-scroll").evaluate((el) => { el.scrollTop = 0; });
    await expect(plan).toBeInViewport({ ratio: 1 });
    expect((await plan.boundingBox())!.height).toBeLessThanOrEqual(64);
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-chat-todo.png` });
  });
});
