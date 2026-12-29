import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "../support/fixtures.ts";

/**
 * Nutzerauftrag 23.12.2026: Unfertige Funktionen tragen ein sichtbares Beta-Schild mit Grund — damit niemand sie
 * mit gesichertem Ergebnis nutzt. Präzisiert am 24.12.2026: nicht im Chat selbst (weder an jeder Antwort noch
 * an der Einmalwahl), nur auf den Seiten und Dialogen der Funktion: Zweitmeinung, „Hier weiterarbeiten“ und
 * der Swarm (in der Messreihe vom 23.12.2026 war dasselbe Modell allein zuverlässiger und sparsamer).
 * Das Schild steht neben Knopf und Überschrift, nie darin: die Specs suchen die Knöpfe mit exaktem Namen.
 */

const BETA = "Beta";

async function antwort(app: Page, origin: string, id: string): Promise<void> {
  await app.goto(`${origin}/#/sessions/${id}`);
  await expect(app.locator(".event.assistant").first()).toBeVisible();
}

test.describe("Beta-Kennzeichnung @tablet @desktop", () => {
  test("Zweitmeinung: kein Schild im Chat, Schild und Grund im Dialog", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Wie baue ich die Suche in der Übersicht um?" });
    await hub.until(async () => (await hub.events(id)).some((event) => event.type === "assistant"), "erste Antwort");
    await antwort(app, hub.origin, id);

    const zeile = app.locator(".event.assistant").first();
    await expect(zeile.getByRole("button", { name: "Zweitmeinung anfragen" })).toBeVisible();
    await expect(zeile.getByTestId("beta-label")).toHaveCount(0);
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

  test("Nur diese Nachricht: die Wahl im Chat trägt kein Beta", async ({ app, hub }) => {
    const claude = await hub.createSession({ adapter: "claude", prompt: "Hallo", model: "opus" });
    await hub.until(async () => (await hub.events(claude)).some((event) => event.type === "assistant"), "erste Antwort");
    await antwort(app, hub.origin, claude);

    await app.locator(".dock-actions .composer-input").first().focus();
    const einmal = app.getByLabel("Nur diese Nachricht");
    await expect(einmal).not.toHaveAttribute("data-tip", /Beta/);
    await einmal.selectOption("sonnet");
    await app.locator(".dock-toggle").click();
    const vorbereitet = app.getByTestId("turn-model-prepared");
    await expect(vorbereitet).toContainText("Nur diese Nachricht: sonnet");
    await expect(vorbereitet).not.toContainText("Beta");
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
