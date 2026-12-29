import { closeHead, expect, openHead, test } from "../support/fixtures.ts";

/**
 * ADR-0180, ADR-0185: Der Chat zeigt die To-do-Liste im Kopf: zugeklappt der laufende Punkt und der Zähler, aufgeklappt die
 * Liste. Er erkennt Gespräche am Projekt, nicht am Harness. Der ACP-Stand-in meldet auf „PLAN“ drei Schritte, einer läuft.
 */
test.describe("Chat: To-do-Liste", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "acp" } } });

  test("Fortschritt im Kopf, Liste auf einen Tipp; die Antwort nennt keine Vorgaben @desktop", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("Bitte PLAN");
    await app.locator(".chat-send").click();
    await expect(app.locator(".head")).toHaveAttribute("data-plan", "yes");
    const plan = (await openHead(app)).getByTestId("session-plan");
    await expect(plan).toContainText("1 erledigt");
    await expect(plan.locator("li.is-now")).toHaveText("Ändern");
    await expect(plan.locator("li.is-next")).toHaveText("Testen");
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-chat-todo-offen.png` });
    await expect(app.locator(".chat-question-text")).toHaveText("Bitte PLAN");
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Zugeklappt bleibt der Kopf eine Zeile und rollt nicht mit dem Gespräch weg.
    await closeHead(app);
    await app.locator(".chat-scroll").evaluate((el) => { el.scrollTop = 0; });
    await expect(app.locator(".head-bar")).toBeInViewport({ ratio: 1 });
    expect((await app.locator(".head").boundingBox())!.height).toBeLessThanOrEqual(72);
    if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-chat-todo.png` });
  });
});
