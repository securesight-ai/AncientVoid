import { join } from "node:path";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P97 T97.2/T97.3: Eine Nachricht mit Passwort wird angehalten; der Entwurf bleibt. „Trotzdem
 * senden“ stellt zu, und der Chat nennt Pfad und Namen — nie den Wert. Ein hinterlegter Wert bleibt
 * unsichtbar, und sein Name genügt.
 */
test.describe("Zugänge im Chat (EPIC-P97)", () => {
  test("Passwort: angehalten, Entwurf bleibt, bewusst gesendet folgt der Hinweis mit Pfad", async ({ app, hub }) => {
    const value = `Holunder-${Date.now()}`;
    const id = await hub.createSession({ adapter: "opencode", prompt: "Start" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "first answer");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat" }).click();
    const feld = app.locator(".composer-input");
    await feld.fill(`Sudo pw ist ${value}`);
    await app.getByRole("button", { name: "Senden" }).click();

    const held = app.getByTestId("secret-hold");
    await expect(held).toContainText("SUDO_PASSWORD");
    await expect(held.locator(".access-path")).toHaveText(join(hub.root, "secrets.env"));
    await held.getByRole("button", { name: "Nicht senden" }).click();
    await expect(held).toHaveCount(0);
    await expect(feld).toHaveValue(`Sudo pw ist ${value}`);
    expect(JSON.stringify(await hub.events(id))).not.toContain("Sudo pw");

    await app.getByRole("button", { name: "Senden" }).click();
    await held.getByRole("button", { name: "Trotzdem senden" }).click();
    const notice = app.getByTestId("access-notice");
    await expect(notice).toHaveCount(1);
    await expect(notice.getByText("Neues Geheimnis gesehen")).toBeVisible();
    await expect(notice.locator(".access-path")).toHaveText(join(hub.root, "secrets.env"));
    await expect(feld).toHaveValue("");
    await expect(app.locator(".tail-scroll")).not.toContainText(value);

    // Von Hand eingetragen: der Name geht durch und meldet nichts, der Wert selbst wird weiter angehalten.
    const stored = `Wacholder-${Date.now()}`;
    await appendFile(join(hub.root, "secrets.env"), `OTHER_PASSWORD=${stored}\n`);
    await hub.until(async () => (await hub.accessNames()).includes("OTHER_PASSWORD"), "secrets file reread");
    await hub.until(async () => (await hub.events(id)).filter((e) => e.payload.kind === "session.turn_end").length >= 2, "second turn done");
    await feld.fill(`benutze ${stored}`);
    await app.getByRole("button", { name: "Senden" }).click();
    await expect(held).toContainText("OTHER_PASSWORD");
    await held.getByRole("button", { name: "Nicht senden" }).click();
    await feld.fill("benutze OTHER_PASSWORD");
    await app.getByRole("button", { name: "Senden" }).click();
    await expect(feld).toHaveValue("");
    expect((await hub.events(id)).filter((e) => String(e.payload.kind).startsWith("access."))).toHaveLength(1);
    expect(JSON.stringify(await hub.events(id))).not.toContain(stored);
  });
});

test.describe("Zugangs-Überwachung (EPIC-P97 T97.4)", () => {
  test.use({ hubOptions: { accessWatch: true } });

  test("erst die Übersicht, dann jede neue Datei einmal in der Glocke", async ({ app, hub }) => {
    const scan = () => hub.api("/api/access/scan", { method: "POST" });
    await scan();
    const folder = join(hub.root, "home", "neues-werkzeug");
    await mkdir(join(hub.root, "home", ".neu"), { recursive: true });
    await mkdir(folder, { recursive: true });
    await writeFile(join(hub.root, "home", ".neu", ".env"), "API_KEY=erfunden-123456\n", { mode: 0o600 });
    await scan();
    await scan();
    await app.reload();
    await app.locator(".notif-bell").click();
    const panel = app.getByRole("dialog", { name: "Benachrichtigungen" });
    await expect(panel.getByText(/Zugänge erfasst/)).toBeVisible();
    await expect(panel.getByText("Neuer Zugang: .neu/.env")).toHaveCount(1);
    await expect(panel).toContainText("API_KEY");
    await expect(panel).not.toContainText("erfunden-123456");
  });
});
