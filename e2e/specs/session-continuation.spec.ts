import { test, expect } from "../support/fixtures.ts";
import type { Locator, Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): „Hier weiterarbeiten“ — die Führung geht aus dem Kartenmenü
 * von A an eine neue Session B und als Rückkehr wieder zu A. Die nativen IDs bleiben, wer führt
 * steht in der Session, und die Rückverweise Quelle ↔ Ziel sind klickbar.
 * T117.20: dieselben Fälle laufen im Projekt tablet und desktop (Tags im Suitennamen).
 */
test.describe("Hier weiterarbeiten — Führung wechseln und zurückkehren (EPIC-P117 T117.15) @tablet @desktop", () => {
  // Die Attrappe meldet eine native Identität (wie jeder Resume-fähige Adapter) — nur so ist messbar, dass sie bleibt.
  test.use({ hubOptions: { interruptedDummy: { resume: true } } });
  const TITEL = "Wanderstab Führung";

  async function ruhig(hub: TestHub, id: string, was: string) {
    await hub.until(async () => {
      const record = (await hub.sessions()).find((s) => s.id === id);
      return record !== undefined && record.status !== "working" && record.status !== "starting";
    }, was);
  }

  function karte(app: Page, texto: string, mitRückverweis: boolean) {
    const cards = app.locator(".session-card").filter({ hasText: texto });
    return mitRückverweis ? cards.filter({ has: app.locator(".session-handover-mark") }) : cards.filter({ hasNot: app.locator(".session-handover-mark") });
  }

  /** Das Modul öffnen: Kartenmenü → „Hier weiterarbeiten…“; die Vorschau steht schon im Feld. */
  async function oeffnen(app: Page, origin: string, quelle: Locator, ziel: "Neue Session" | "Bestehende verknüpfte Session") {
    await app.goto(`${origin}/#/`);
    await quelle.locator(".row-menu-btn").click();
    await quelle.getByRole("menuitem", { name: "Hier weiterarbeiten…" }).click();
    const modal = app.getByRole("dialog", { name: "Hier weiterarbeiten" });
    await expect(modal).toBeVisible();
    // Die Vorschau des Übergabetexts steht im Feld — gesichtet und editierbar, nichts startet ohne Bestätigung.
    await expect(modal.getByLabel("Übergabetext")).not.toHaveValue("");
    await modal.getByLabel("Ziel", { exact: true }).selectOption({ label: ziel });
    return modal;
  }

  async function bestaetigen(app: Page, modal: Locator) {
    await modal.getByRole("button", { name: "Hier weiterarbeiten", exact: true }).click();
    await expect(modal).toBeHidden();
  }

  test("A→B: die Führung wechselt aus dem Kartenmenü, die Quelle gibt ab und erklärt es am Composer, Rückverweise sind klickbar", async ({ app, hub }) => {
    const a = await hub.createSession({ adapter: "dummy", prompt: TITEL, workspaceMode: "direct" });
    await ruhig(hub, a, "Quelle ist ruhig");
    await oeffnen(app, hub.origin, karte(app, TITEL, false), "Neue Session").then((modal) => bestaetigen(app, modal));

    // Der Hub hat die Führung verbucht; das Ziel ist angekommen und führt.
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_moved"), "Führung verbucht");
    const b = String((await hub.events(a)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    await hub.until(async () => (await hub.events(b)).some((e) => e.payload.kind === "session.lead_arrived"), "Führung am Ziel angekommen");
    // Die App öffnet das Ziel; dort steht die Führung und ein klickbarer Rückverweis zur Quelle.
    await expect(app).toHaveURL(new RegExp(`#/sessions/${b}`));
    const banner = app.getByTestId("lead-banner");
    await expect(banner).toContainText("führt");
    await expect(banner.getByRole("link", { name: /Quell-Session/ })).toHaveAttribute("href", new RegExp(`#/sessions/${a}`));

    // Die Quelle zeigt „abgegeben“ mit dem Ziel als Link und erklärt die Sperre am Composer.
    await app.goto(`${hub.origin}/#/sessions/${a}`);
    await expect(app.getByTestId("lead-banner")).toContainText("abgegeben");
    const zielLink = app.getByTestId("lead-banner").getByRole("link", { name: /Führt jetzt/ });
    await expect(zielLink).toHaveAttribute("href", new RegExp(`#/sessions/${b}`));
    await expect(app.getByTestId("lead-note")).toContainText("abgegeben");
    // Klickbar: der Link öffnet das Ziel.
    await zielLink.click();
    await expect(app).toHaveURL(new RegExp(`#/sessions/${b}`));
  });

  test("A→B→A: die Rückkehr geht in die verknüpfte Session — A führt wieder mit neuem Übergabetext, die nativen IDs bleiben", async ({ app, hub }) => {
    const a = await hub.createSession({ adapter: "dummy", prompt: TITEL, workspaceMode: "direct" });
    await ruhig(hub, a, "Quelle ist ruhig");
    await oeffnen(app, hub.origin, karte(app, TITEL, false), "Neue Session").then((modal) => bestaetigen(app, modal));
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_moved"), "Führung verbucht");
    const b = String((await hub.events(a)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    await hub.until(async () => (await hub.events(b)).some((e) => e.payload.kind === "session.lead_arrived"), "Führung am Ziel angekommen");
    await ruhig(hub, b, "Ziel ist ruhig");
    const vorher = new Map((await hub.sessions()).filter((s) => s.id === a || s.id === b).map((s) => [s.id, s.nativeSessionId]));
    expect(vorher.get(a)).toBeTruthy();

    const modal = await oeffnen(app, hub.origin, karte(app, TITEL, true), "Bestehende verknüpfte Session");
    await modal.getByLabel("Verknüpfte Session").selectOption(a);
    await modal.getByLabel("Übergabetext").fill("Und zurück: der Wanderstab");
    await bestaetigen(app, modal);

    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_arrived"), "Führung zurück bei A");
    await expect(app).toHaveURL(new RegExp(`#/sessions/${a}`));
    await expect(app.getByTestId("lead-banner")).toContainText("führt");
    // A arbeitet mit dem neuen Übergabetext und derselben nativen ID; B hat abgegeben und behält seine.
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.prompt" && JSON.stringify(e.payload).includes("Und zurück")), "neuer Übergabetext bei A");
    const nachher = new Map((await hub.sessions()).filter((s) => s.id === a || s.id === b).map((s) => [s.id, s.nativeSessionId]));
    expect(nachher).toEqual(vorher);
    expect((await hub.sessions()).find((s) => s.id === b)!.status).toBe("stopped");
  });
  test("Status unklar: fehlt das Ziel, zeigt die Quelle es und erklärt die Sperre — „Führung zurückholen“ macht sie wieder führend", async ({ app, hub }) => {
    const a = await hub.createSession({ adapter: "dummy", prompt: TITEL, workspaceMode: "direct" });
    await ruhig(hub, a, "Quelle ist ruhig");
    await oeffnen(app, hub.origin, karte(app, TITEL, false), "Neue Session").then((modal) => bestaetigen(app, modal));
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_moved"), "Führung verbucht");
    const b = String((await hub.events(a)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    await hub.until(async () => (await hub.events(b)).some((e) => e.payload.kind === "session.lead_arrived"), "Führung am Ziel angekommen");
    await ruhig(hub, b, "Ziel ist ruhig");

    // Das Ziel verschwindet — erst stoppen (löschen geht nur ruhig), dann weg: die Quelle findet ihre Führung nicht mehr.
    await hub.api(`/api/sessions/${b}/stop`, { method: "POST", body: "{}" });
    await hub.until(async () => (await hub.sessions()).find((s) => s.id === b)?.status === "stopped", "Ziel gestoppt");
    expect((await hub.api(`/api/sessions/${b}`, { method: "DELETE" })).status).toBe(204);
    await app.goto(`${hub.origin}/#/sessions/${a}`);
    await expect(app.getByTestId("lead-banner")).toContainText("Status unklar");
    await expect(app.getByTestId("lead-note")).toContainText("Status unklar");
    await app.getByTestId("lead-banner").getByRole("button", { name: "Führung zurückholen" }).click();
    await expect(app.getByTestId("lead-banner")).toContainText("führt");
    await expect(app.getByTestId("lead-note")).toHaveCount(0);
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_reclaimed"), "Führung zurückgeholt");
  });
});
