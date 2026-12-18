import { test, expect } from "../support/fixtures.ts";
import type { Locator, Page } from "@playwright/test";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): „Hier weiterarbeiten“ — die Führung geht aus dem Kartenmenü
 * von A an eine neue Session B und als Rückkehr wieder zu A. Die nativen IDs bleiben, wer führt
 * steht in der Session, und die Rückverweise Quelle ↔ Ziel sind klickbar.
 * T117.20: dieselben Fälle laufen im Projekt tablet und desktop (Tags im Suitennamen).
 * T117.21 (ADR-0155 §5): ohne Verbindung bleibt der Stand der Führung mit Zeitstempel stehen und ihr Versand ist gesperrt.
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
    // EPIC-P117 T117.21 (ADR-0155 §5): ohne Verbindung bleibt der Stand mit seiner Zeit stehen — auch das Zurückholen ist gesperrt.
    const zurueck = app.getByTestId("lead-banner").getByRole("button", { name: "Führung zurückholen" });
    await app.context().setOffline(true);
    await expect(zurueck).toBeDisabled();
    await expect(app.getByTestId("lead-offline")).toContainText("Letzter bekannter Stand von");
    await app.context().setOffline(false);
    await expect(zurueck).toBeEnabled();
    await zurueck.click();
    await expect(app.getByTestId("lead-banner")).toContainText("führt");
    await expect(app.getByTestId("lead-note")).toHaveCount(0);
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_reclaimed"), "Führung zurückgeholt");
  });

  /**
   * EPIC-P117 T117.21 / ADR-0155 §5 (K10, AC-P117-3): „Hier weiterarbeiten“ ohne Verbindung. Der Dialog steht
   * offen mit geladener Vorschau, dann fällt die Verbindung aus: Senden ist gesperrt und sagt es, ein offline
   * gewähltes Ziel wirkt nicht. Online lädt das Formular den Stand nach und sendet genau einmal.
   * (Offline geöffnet wird der Dialog hier nicht geprüft: ohne Service-Worker-Cache ist die Übersicht ohne
   * Verbindung nicht erreichbar — „Failed to fetch“.)
   */
  test("offline: „Hier weiterarbeiten“ ist gesperrt und sagt es, ein offline gewähltes Ziel wirkt nicht — online lädt das Formular nach und sendet genau einmal (ADR-0155 §5, AC-P117-3)", async ({ app, hub }) => {
    const a = await hub.createSession({ adapter: "dummy", prompt: TITEL, workspaceMode: "direct" });
    await ruhig(hub, a, "Quelle ist ruhig");
    await oeffnen(app, hub.origin, karte(app, TITEL, false), "Neue Session").then((modal) => bestaetigen(app, modal));
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_moved"), "Führung verbucht");
    const b = String((await hub.events(a)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    await hub.until(async () => (await hub.events(b)).some((e) => e.payload.kind === "session.lead_arrived"), "Führung am Ziel angekommen");
    await ruhig(hub, b, "Ziel ist ruhig");
    const wechsel = async () => (await hub.events(b)).filter((e) => e.payload.kind === "session.lead_moving").length;
    const gesperrt = "Offline — Senden ist gesperrt.";

    // Der Dialog steht offen, die Vorschau ist geladen — dann fällt die Verbindung aus.
    const modal = await oeffnen(app, hub.origin, karte(app, TITEL, true), "Neue Session");
    const knopf = modal.getByRole("button", { name: "Hier weiterarbeiten", exact: true });
    await expect(knopf).toBeEnabled();
    // Die Ankunft der Führung aus A steht schon als `lead_moving` in Bs Verlauf — gezählt wird, was ab jetzt dazukommt.
    const basis = await wechsel();
    await app.context().setOffline(true);
    await expect(modal.getByText(gesperrt)).toBeVisible();
    await expect(knopf).toBeDisabled();
    await app.waitForTimeout(400);
    expect(await wechsel(), "offline ist nichts verbucht").toBe(basis);

    // Unter der getrennten Verbindung geht an B weiter, und das Feld wird geleert — die App erfährt beides erst online.
    await hub.api(`/api/sessions/${b}/steer`, { body: { kind: "prompt", text: "NEU_WEAEHREND_OFFLINE" } });
    await ruhig(hub, b, "Ziel ist wieder ruhig");
    await modal.getByLabel("Übergabetext").fill("");

    // Online: die Sperre weicht, das leere Feld lädt den neuen Stand, und derselbe Auftrag geht genau einmal weg.
    await app.context().setOffline(false);
    await expect(modal.getByText(gesperrt)).toHaveCount(0);
    await expect(modal.getByLabel("Übergabetext")).toHaveValue(/NEU_WEAEHREND_OFFLINE/);
    await expect(knopf).toBeEnabled();
    await bestaetigen(app, modal);
    await hub.until(async () => (await wechsel()) === basis + 1, "Führung verbucht");
    const c = String((await hub.events(b)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    await expect(app).toHaveURL(new RegExp(`#/sessions/${c}`));
    await expect(app.getByTestId("lead-banner")).toContainText("führt");
    expect(await wechsel(), "genau ein Versand").toBe(basis + 1);
  });

  /**
   * EPIC-P117 T117.21 / ADR-0155 §5 (K10, AC-P117-3): die Führung ohne Verbindung. An der abgegebenen Quelle
   * bleiben Führung und Sperrgrund stehen und nennen den Stand mit seiner Zeit. Was unter der getrennten
   * Verbindung am Ziel passiert, sieht die App offline nicht — online prüft sie das Ziel neu.
   */
  test("offline: Führung und Sperrgrund bleiben an der Quelle stehen und nennen den Stand mit seiner Zeit, Senden ist gesperrt — online wird das Ziel neu geprüft (ADR-0155 §5, AC-P117-3)", async ({ app, hub }) => {
    const a = await hub.createSession({ adapter: "dummy", prompt: TITEL, workspaceMode: "direct" });
    await ruhig(hub, a, "Quelle ist ruhig");
    await oeffnen(app, hub.origin, karte(app, TITEL, false), "Neue Session").then((modal) => bestaetigen(app, modal));
    await hub.until(async () => (await hub.events(a)).some((e) => e.payload.kind === "session.lead_moved"), "Führung verbucht");
    const b = String((await hub.events(a)).findLast((e) => e.payload.kind === "session.lead_moved")!.payload.to);
    const banner = () => app.getByTestId("lead-banner");

    await app.goto(`${hub.origin}/#/sessions/${a}`);
    await expect(banner()).toContainText("abgegeben");
    await expect(app.getByTestId("lead-note")).toContainText("abgegeben");

    const vorOffline = Date.now();
    await app.context().setOffline(true);
    await expect(banner()).toContainText("abgegeben");
    await expect(app.getByTestId("lead-note")).toContainText("abgegeben");
    const stand = banner().getByTestId("lead-offline");
    await expect(stand).toContainText("Letzter bekannter Stand von");
    // Die Zeit gehört zum Stand, nicht zur Uhr des Geräts: nicht später als der Offline-Gang, und sie bleibt stehen.
    const text = (await stand.textContent()) ?? "";
    const hhmmss = /(\d{2}):(\d{2}):(\d{2})/.exec(text);
    expect(hhmmss).not.toBeNull();
    const als = new Date(vorOffline);
    als.setHours(Number(hhmmss![1]), Number(hhmmss![2]), Number(hhmmss![3]), 0);
    expect(als.getTime()).toBeLessThanOrEqual(vorOffline + 1000);
    await app.waitForTimeout(1500);
    expect((await stand.textContent()) ?? "").toBe(text);

    // Senden ist gesperrt wie in jeder Session ohne Verbindung; der Grund am Composer bleibt.
    await app.getByPlaceholder("Antworten…").fill("Offline geschrieben");
    await expect(app.getByRole("button", { name: /^(Senden|Weiter)$/ })).toBeDisabled();
    await app.getByPlaceholder("Antworten…").fill("");

    // Das Ziel verschwindet ohne Verbindung: offline bleibt der letzte Stand, online wird er geprüft.
    await hub.api(`/api/sessions/${b}/stop`, { method: "POST", body: "{}" });
    await hub.until(async () => (await hub.sessions()).find((s) => s.id === b)?.status === "stopped", "Ziel gestoppt");
    expect((await hub.api(`/api/sessions/${b}`, { method: "DELETE" })).status).toBe(204);
    await expect(banner()).toContainText("abgegeben");
    await app.context().setOffline(false);
    await expect(banner().getByTestId("lead-offline")).toHaveCount(0);
    await expect(banner()).toContainText("Status unklar");
  });
});
