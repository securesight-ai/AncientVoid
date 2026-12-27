import { join } from "node:path";
import { appendFile, chmod, mkdir, writeFile } from "node:fs/promises";
import { Broker } from "../../apps/broker/src/broker.ts";
import { services } from "../../apps/broker/src/services.ts";
import { test, expect } from "../support/fixtures.ts";

/**
 * EPIC-P97 T97.2/T97.3: Eine Nachricht mit Passwort wird angehalten; der Entwurf bleibt. „Trotzdem
 * senden“ stellt zu, und der Chat nennt Pfad und Namen — nie den Wert. Ein hinterlegter Wert bleibt
 * unsichtbar, und sein Name genügt.
 *
 * Die Eingabe seit EPIC-P124 (Karte, Fenster, Zustand der Eingabe-Origin) prüfen
 * `zugaenge-eingabe.spec.ts` und `zugaenge-editor-hinweis.spec.ts`.
 */
test.describe("Zugänge im Chat (EPIC-P97)", () => {
  test("Privater Schlüssel führt direkt zur Dateianleitung und bleibt im Entwurf @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Start" });
    await hub.until(async () => (await hub.events(id)).some(e => e.type === "assistant"), "first answer");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    const draft = ["-----BEGIN ", "PRIVATE KEY-----\nQUJD\n-----END ", "PRIVATE KEY-----"].join("");
    const field = app.locator(".composer-input");
    await field.fill(draft);
    await app.getByRole("button", { name: "Senden" }).click();
    const held = app.getByTestId("secret-hold");
    await expect(held).toContainText("PRIVATE_KEY");
    await expect(held).not.toContainText("secrets.env");
    await held.getByRole("button", { name: "Zugang einrichten" }).click();
    const setup = app.getByTestId("access-proposal-dialog");
    await expect(setup).toContainText("keys/");
    await expect(setup.locator("input,textarea")).toHaveCount(0);
    expect(await setup.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await setup.locator(".ui-modal-cancel").click();
    await expect(field).toHaveValue(draft);
    expect(JSON.stringify(await hub.events(id))).not.toContain("QUJD");
  });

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
    await notice.getByRole("button", { name: "Zugang einrichten" }).click();
    const setup = app.getByTestId("access-proposal-dialog");
    await expect(setup).toContainText("sudo av-zugang-edit rules");
    await expect(setup.locator("input,textarea")).toHaveCount(0);
    await expect(setup.getByText("Formular öffnen")).toHaveCount(0);
    await setup.locator(".ui-modal-cancel").click();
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

    // Nutzerauftrag über Issue #171: Die Karte hat einen Anleitung-Knopf — er
    // öffnet das Neusitzungsformular, vorbefüllt mit dem Auftrag (Name und Pfad,
    // nie ein Wert).
    await expect(notice.getByRole("button", { name: "Um Anleitung bitten" })).toBeVisible();
    await notice.getByRole("button", { name: "Um Anleitung bitten" }).click();
    await expect(app).toHaveURL(/#\/neu$/);
    await expect(feld).toHaveValue(/SUDO_PASSWORD/);
    await expect(feld).toHaveValue(/Erklär/);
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

    // T97.6: die Meldung führt zur Ansicht; dort Pfad, Grenze, Funde und „Jetzt prüfen“.
    await panel.getByText("Neuer Zugang: .neu/.env").click();
    await expect(app).toHaveURL(/#\/einstellungen\/zugaenge$/);
    const view = app.getByTestId("access-settings");
    await expect(view).toBeInViewport();
    await expect(view.getByTestId("access-file-path")).toHaveText(join(hub.root, "secrets.env"));
    await expect(view).toContainText("Stufe 1: Agenten laufen unter demselben Konto");
    await expect(view).toContainText("Noch keine Einträge.");
    await expect(view.getByTestId("access-inventory")).toContainText(join(hub.root, "home", ".neu", ".env"));
    await appendFile(join(hub.root, "secrets.env"), "API_KEY=erfunden-654321\n");
    await hub.until(async () => (await hub.accessNames()).includes("API_KEY"), "secrets file reread");
    await writeFile(join(folder, ".env"), "SECOND_TOKEN=erfunden-123456\n", { mode: 0o644 });
    await mkdir(join(hub.root, "home", ".offen"), { recursive: true });
    await writeFile(join(hub.root, "home", ".offen", ".env"), "DB_PASSWORD=erfunden-123456\n", { mode: 0o644 });
    await chmod(join(hub.root, "home", ".offen", ".env"), 0o644);
    await view.getByRole("button", { name: "Jetzt prüfen" }).click();
    await expect(view.getByTestId("access-inventory")).toContainText("Rechte 644: für andere lesbar");
    await app.reload();
    await expect(view.getByText("API_KEY", { exact: true }).first()).toBeVisible();
    await expect(view).not.toContainText("erfunden-");
  });
});

test.describe("Zugangs-Vermittler (EPIC-P97 T97.10)", () => {
  test("Ansicht nennt seine Dateien und Regeln, den Rest der alten Datei und seinen Ausfall", async ({ app, hub }) => {
    const configDir = join(hub.root, "broker");
    await mkdir(configDir, { recursive: true });
    await writeFile(join(configDir, "secrets.env"), "DIENST_KEY=Berberitze-7712\n", { mode: 0o600 });
    await writeFile(join(configDir, "rules.json"), JSON.stringify({ sudo: { dienst: ["/usr/bin/systemctl", "restart", "beispiel.service"] }, ssh: { kiste: { host: "kiste.example", user: "pflege", secret: "FEHLT_PW" } } }));
    await writeFile(join(configDir, "group"), "");
    await appendFile(join(hub.root, "secrets.env"), "ALT_PASSWORD=Eberesche-3305\n");
    const broker = new Broker({ configDir, socketPath: join(hub.root, "broker.sock"), allowUids: [process.getuid!()], services: services(), groupFile: join(configDir, "group") });
    await broker.start();
    try {
      await hub.until(async () => (await hub.api<{ broker?: { reachable: boolean } }>("/api/access")).body.broker?.reachable === true, "broker seen", 15_000);
      await app.goto(`${hub.origin}/#/einstellungen/zugaenge`);
      const view = app.getByTestId("access-settings");
      await expect(view.getByTestId("access-file-path")).toHaveText(join(configDir, "secrets.env"));
      await expect(view).toContainText("sudo av-zugang-edit secrets");
      const rules = view.getByTestId("access-broker");
      await expect(rules).toContainText("/usr/bin/systemctl restart beispiel.service");
      await expect(rules).toContainText("pflege@kiste.example:22");
      await expect(rules.getByText("nicht bereit")).toHaveCount(2);
      await expect(view.getByTestId("access-unmoved")).toContainText("ALT_PASSWORD");
      await expect(view).toContainText("noch können Agenten Werte lesen");
      await expect(view).not.toContainText("Berberitze");
      await expect(view).not.toContainText("Eberesche");
    } finally {
      await broker.stop();
    }
    await hub.until(async () => (await hub.api<{ broker?: { reachable: boolean } }>("/api/access")).body.broker?.reachable === false, "broker gone", 15_000);
    await app.reload();
    await expect(app.getByTestId("access-settings")).toContainText("Der Vermittler antwortet nicht");
  });
});
