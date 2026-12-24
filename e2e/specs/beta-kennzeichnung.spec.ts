import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "../support/fixtures.ts";

/**
 * Nutzerauftrag 23.12.2026: Unfertige Funktionen tragen an ihrem Einstieg ein sichtbares Beta-Schild mit
 * Grund — damit niemand sie mit gesichertem Ergebnis nutzt. Zweitmeinung, „Hier weiterarbeiten“ und
 * „Nur diese Nachricht“ (EPIC-P117, noch nicht am eigenen Rechner abgenommen, BUG-0445/BUG-0446) und
 * der Swarm (in der Messreihe vom 23.12.2026 war dasselbe Modell allein zuverlässiger und sparsamer).
 * Das Schild steht neben Knopf und Überschrift, nie darin: die Specs suchen die Knöpfe mit exaktem Namen.
 * Ausnahme die Einmalwahl: Die Zeile über dem Eingabefeld hat keinen freien Platz (EPIC-P119 T119.2),
 * dort trägt der Tooltip der Wahl den Grund und das Badge der gewählten Wahl das Schild.
 */

const BETA = "Beta";

async function antwort(app: Page, origin: string, id: string): Promise<void> {
  await app.goto(`${origin}/#/sessions/${id}`);
  await expect(app.locator(".event.assistant").first()).toBeVisible();
}

test.describe("Beta-Kennzeichnung @tablet @desktop", () => {
  test("Zweitmeinung: Schild an der Aktion und im Dialog, der Grund steht im Dialog", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Wie baue ich die Suche in der Übersicht um?" });
    await hub.until(async () => (await hub.events(id)).some((event) => event.type === "assistant"), "erste Antwort");
    await antwort(app, hub.origin, id);

    const zeile = app.locator(".event.assistant").first();
    await expect(zeile.getByTestId("beta-label")).toHaveText(BETA);
    await zeile.getByRole("button", { name: "Zweitmeinung anfragen" }).click();
    const modal = app.getByTestId("second-opinion-modal");
    await expect(modal.getByTestId("beta-label")).toHaveText(BETA);
    await expect(modal.locator(".beta-hint")).toContainText("noch nicht abgenommen");
  });

  test("Hier weiterarbeiten: Schild im Dialog, der Knopf heißt weiter exakt wie vorher", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "BETA_FUEHRUNG Wie baue ich die Suche um?" });
    await hub.until(async () => (await hub.events(id)).some((event) => event.type === "assistant"), "erste Antwort");
    await app.goto(`${hub.origin}/#/`);
    const karte: Locator = app.locator(".session-card").filter({ hasText: "BETA_FUEHRUNG" }).first();
    await karte.locator(".row-menu-btn").click();
    await karte.getByRole("menuitem", { name: "Hier weiterarbeiten…" }).click();

    const modal = app.getByRole("dialog", { name: "Hier weiterarbeiten" });
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId("beta-label")).toHaveText(BETA);
    await expect(modal.locator(".beta-hint")).toContainText("noch nicht abgenommen");
    await expect(modal.getByRole("button", { name: "Hier weiterarbeiten", exact: true })).toBeVisible();
  });

  test("Nur diese Nachricht: der Grund steht als Tooltip an der Wahl, das gewählte Badge trägt das Schild", async ({ app, hub }) => {
    const claude = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "opus" });
    await hub.until(async () => (await hub.events(claude)).some((event) => event.type === "assistant"), "erste Antwort");
    await antwort(app, hub.origin, claude);

    // In der Zeile über dem Eingabefeld hat kein Schild Platz (EPIC-P119 T119.2): dort wirkt nur der Tooltip.
    const einmal = app.getByLabel("Nur diese Nachricht");
    // Die PWA führt Tooltips als data-tip, nicht als native title.
    await expect(einmal).toHaveAttribute("data-tip", /^Beta: noch nicht abgenommen/);
    await einmal.selectOption("sonnet");
    await app.locator(".dock-toggle").click();
    const vorbereitet = app.getByTestId("turn-model-prepared");
    await expect(vorbereitet).toContainText("Beta · Nur diese Nachricht: sonnet");
    await vorbereitet.getByRole("button", { name: "Einmalwahl aufheben" }).click();
  });

  test("Schwarm: Schild in der Liste und im Formular, der Grund nennt die Messung", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/swarms`);
    await expect(app.getByTestId("swarms-pane").getByTestId("beta-label")).toHaveText(BETA);
    await app.getByRole("button", { name: "Neuer Swarm", exact: true }).click();

    const form = app.getByTestId("swarm-new");
    await expect(form.getByTestId("beta-label")).toHaveText(BETA);
    await expect(form.locator(".beta-hint")).toContainText("Messreihe vom 23.12.2026");
  });
});
