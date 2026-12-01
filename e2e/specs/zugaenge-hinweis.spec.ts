import { join } from "node:path";
import { appendFile } from "node:fs/promises";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P97 T97.2: Taucht ein Passwort auf, nennt der Chat den Pfad der Zugangsdatei und einen
 * Namen — nie den Wert. Ein dort hinterlegter Wert löst keinen Hinweis mehr aus.
 */
test.describe("Hinweis auf neue Zugänge (EPIC-P97)", () => {
  test("neues Passwort: Chat nennt Pfad und Namen; hinterlegt bleibt es still und unsichtbar", async ({ app, hub }) => {
    const value = `Holunder-${Date.now()}`;
    const id = await hub.createSession({ adapter: "opencode", prompt: `Sudo pw ist ${value}` });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();

    const notice = app.getByTestId("access-notice");
    await expect(notice).toHaveCount(1);
    await expect(notice.getByText("Neues Geheimnis gesehen")).toBeVisible();
    await expect(notice).toContainText("SUDO_PASSWORD");
    await expect(notice.locator(".access-path")).toHaveText(join(hub.root, "secrets.env"));
    await expect(app.locator(".tail-scroll")).not.toContainText(value);

    // Von Hand eingetragen: dieselbe Art Nachricht meldet nichts mehr, der Wert bleibt unkenntlich.
    const stored = `Wacholder-${Date.now()}`;
    await appendFile(join(hub.root, "secrets.env"), `OTHER_PASSWORD=${stored}\n`);
    await hub.until(async () => (await hub.accessNames()).includes("OTHER_PASSWORD"), "secrets file reread");
    const second = await hub.createSession({ adapter: "opencode", prompt: `OTHER_PASSWORD=${stored} bitte nutzen` });
    await hub.until(async () => (await hub.events(second)).some((e) => e.type === "assistant"), "answer");
    const events = await hub.events(second);
    expect(events.filter((e) => String(e.payload.kind).startsWith("access."))).toEqual([]);
    expect(JSON.stringify(events)).not.toContain(stored);
  });
});
