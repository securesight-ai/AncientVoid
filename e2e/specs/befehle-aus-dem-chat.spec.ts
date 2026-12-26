import { test, expect, sessionTab } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/** EPIC-P126 (ADR-0168): Befehle aus dem Chat — „!“ im Feld führt aus, was ein Mensch getippt hat. */

const feld = (app: Page) => app.getByPlaceholder("Antworten…");
const hinweis = (app: Page) => app.locator(".composer-notice").filter({ hasText: "Wird als Befehl" });
/** Am Handy macht die Eingabetaste eine neue Zeile — gesendet wird mit dem Knopf. */
const senden = (app: Page) => app.getByRole("button", { name: "Senden", exact: true }).click();
const karte = (app: Page) => app.getByTestId("shell-command");
const ergebnis = (app: Page) => app.getByTestId("shell-result");
const fehler = (app: Page) => app.locator(".dock-actions .reply-error");

/** Eine fertige Dummy-Session, im Chat geöffnet. */
async function chatOeffnen(app: Page, hub: TestHub, adapter: string, prompt: string) {
  const id = await hub.createSession({ adapter, prompt });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig", 20_000);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(app.locator(".session-live")).toBeVisible();
}

test.describe("Befehle aus dem Chat (EPIC-P126)", () => {
  test("„! echo …“ läuft im Arbeitsordner der Session; der Chat zeigt Befehl, Zustand und Ausgabe (AC-P126-1)", async ({ app, hub }) => {
    await chatOeffnen(app, hub, "dummy", "Start");
    await feld(app).fill("! echo hallo-aus-dem-chat");
    // Vor dem Senden sagt die Zeile, was passiert — der Hinweis verschwindet bei einem Prompt.
    await expect(hinweis(app)).toBeVisible();
    await senden(app);
    await expect(karte(app)).toContainText("! echo hallo-aus-dem-chat");
    await expect(karte(app)).toHaveAttribute("data-state", "succeeded", { timeout: 15_000 });
    await expect(ergebnis(app)).toContainText("hallo-aus-dem-chat");
    await expect(feld(app)).toHaveValue("");

    // Im Arbeitsordner der Session, nicht im Ordner des Hubs.
    await feld(app).fill("! pwd");
    await senden(app);
    // Die Session arbeitet in ihrem eigenen Worktree: data/worktrees/<Session-Id>.
    const id = app.url().split("/sessions/")[1]!.split("/")[0]!;
    await expect(ergebnis(app).last()).toContainText(`/worktrees/${id}`, { timeout: 15_000 });
  });

  test("„!“ ohne Befehl fragt nach; „!wichtig“ bleibt ein Prompt (AC-P126-5)", async ({ app, hub }) => {
    await chatOeffnen(app, hub, "dummy", "Start");
    await feld(app).fill("!");
    await expect(hinweis(app)).toBeVisible();
    await senden(app);
    await expect(fehler(app)).toContainText("Hinter „!“ fehlt der Befehl.");
    await expect(karte(app)).toHaveCount(0);
    await expect(feld(app)).toHaveValue("!");

    // Der Fluchtweg: „!“ ohne Leerzeichen dahinter geht an den Agenten.
    await feld(app).fill("!wichtig bitte antworten");
    await expect(hinweis(app)).toHaveCount(0);
    await senden(app);
    await expect(app.locator(".tail-scroll").getByText("!wichtig bitte antworten")).toBeVisible({ timeout: 15_000 });
    await expect(karte(app)).toHaveCount(0);
  });

  test("Neben einem laufenden Befehl wird der zweite abgelehnt — mit Grund; „Stoppen“ beendet; „Befehle“ führt ihn (AC-P126-8)", async ({ app, hub }) => {
    await chatOeffnen(app, hub, "dummy", "Start");
    await feld(app).fill("! sleep 30");
    await senden(app);
    await expect(karte(app)).toHaveAttribute("data-state", "running", { timeout: 15_000 });
    await feld(app).fill("! echo zweiter");
    await senden(app);
    await expect(fehler(app)).toContainText("erst stoppen oder abwarten");
    await expect(karte(app)).toHaveCount(1);
    await karte(app).getByRole("button", { name: "Stoppen" }).click();
    await expect(karte(app)).toHaveAttribute("data-state", "stopped", { timeout: 15_000 });

    // Die Karte im Chat trägt das Ende; die ganze Ausgabe und der Lauf stehen unter „Befehle“.
    await sessionTab(app, "Befehle");
    const getippt = app.locator(".code-actions").getByTestId("typed-commands");
    await expect(getippt).toContainText("! sleep 30");
    await expect(getippt.getByRole("button", { name: "gestoppt" })).toBeVisible();
  });

  test("„Übernehmen“ an einem Shell-Code-Block legt „! …“ ins Feld und führt nichts aus (AC-P126-2)", async ({ app, hub }) => {
    await chatOeffnen(app, hub, "claude", "Bitte BEFEHLSBLOCK zeigen");
    // Am Handy steht eine mehrzeilige Antwort im Überblick gefaltet.
    await app.getByRole("button", { name: "Ganze Nachricht zeigen" }).click();
    const uebernehmen = app.getByTestId("take-command");
    // Nur der Bash-Block trägt den Knopf — der Python-Block daneben nicht.
    await expect(uebernehmen).toHaveCount(1, { timeout: 15_000 });
    await uebernehmen.click();
    await expect(feld(app)).toHaveValue("! echo aus-der-antwort");
    // Nichts läuft, solange die Person nicht sendet.
    await expect(karte(app)).toHaveCount(0);
    await senden(app);
    await expect(karte(app)).toContainText("! echo aus-der-antwort");
    await expect(ergebnis(app)).toContainText("aus-der-antwort", { timeout: 15_000 });
  });
});
