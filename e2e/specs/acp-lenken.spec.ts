import { test, expect, sessionTab } from "../support/fixtures.ts";

/**
 * ADR-0085: Nennt die Config eines ACP-Agenten seine Erweiterungsmethode (`steerMethod`), lässt sich im laufenden Zug
 * lenken. Der Stand-in wartet auf „LENKBAR“ mitten im Zug auf eine Nachricht und zitiert sie in der Antwort.
 */
test.describe("ACP: Lenken im laufenden Zug", () => {
  test.use({ hubOptions: { acpSteer: true } });

  test("„Jetzt lenken“ erreicht den laufenden Zug — keine Vormerkung, eine Antwort", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "acp", prompt: "Bitte LENKBAR" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await sessionTab(app, "Chat");
    await app.getByTestId("delivery-toggle").click();
    await expect(app.getByTestId("send-now")).toHaveText("Jetzt lenken");
    await app.getByPlaceholder("Antworten…").fill("bitte kürzer");
    await app.getByTestId("send-now").click();
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    const antworten = (await hub.events(id)).filter((e) => e.type === "assistant").map((e) => String(e.payload.text));
    expect(antworten).toHaveLength(1);
    expect(antworten[0]).toContain("gelenkt: bitte kürzer");
    expect((await hub.api<unknown[]>(`/api/sessions/${id}/queue`)).body).toEqual([]);
  });
});
