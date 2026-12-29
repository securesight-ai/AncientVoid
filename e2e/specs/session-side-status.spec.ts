import { test, expect, openHead, headAction } from "../support/fixtures.ts";

/**
 * EPIC-P100 T100.5 (AC-P100-1, AC-P100-4, AC-P100-7): ein registrierter Hintergrundjob zeigt „Background Task“
 * an Karte und Fenster; in der Session steht er unter „Nebenbei“ im aufgeklappten Kopf.
 */
test.describe("Session-Nebenstatus", () => {
  test("zwei Hintergrundjobs stehen mit Namen im aufgeklappten Kopf", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Nebenstatus zeigen" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    for (const [jobId, label] of [["build", "Build läuft"], ["watch", "Datei-Beobachter"]] as const) {
      const ack = await hub.api(`/api/sessions/${id}/activity`, { method: "POST", body: { id: jobId, kind: "job", state: "running", label } });
      expect(ack.status).toBe(200);
    }
    await hub.until(async () => {
      const body = (await hub.api<{ sideStatus?: { kinds: string[] } }>(`/api/sessions/${id}`)).body;
      return body.sideStatus?.kinds.includes("background") === true;
    }, "Nebenstatus background im Hub");

    await app.goto(`${hub.origin}/#/sessions/${id}`);
    // ADR-0185: im Kopf stehen die Nebenläufe unter „Nebenbei“, erst aufgeklappt.
    const beside = (await openHead(app)).locator(".head-facts div").filter({ has: app.getByText("Nebenbei", { exact: true }) });
    await expect(beside.locator("li")).toHaveCount(2);
    await expect(beside).toContainText("Build läuft");
    await expect(beside).toContainText("Datei-Beobachter");
  });

  test("ohne Nebenlauf steht dort nichts davon", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Ruhig" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(await openHead(app)).not.toContainText("Nebenbei");
  });

  /**
   * EPIC-P123 T123.7 (AC-P123-13): Eine Session ohne Zug mit Hintergrundläufen sagt in Liste, Projektansicht,
   * Hosts-Ansicht und Handy-Karte „arbeitet“ — mit Zahl, Name und Laufzeit; die Herkunft steht an der Marke.
   */
  test("Hintergrundläufe ohne Zug: Liste, Projekte, Hosts und Handy-Karte zeigen „arbeitet“ mit Zahl, Name und Laufzeit (AC-P123-13)", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "opencode", prompt: "Läufe überall sichtbar" });
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    for (const [jobId, label] of [["build", "Build läuft\nzweite Zeile: npm run build"], ["watch", "Datei-Beobachter"]] as const) {
      expect((await hub.api(`/api/sessions/${id}/activity`, { method: "POST", body: { id: jobId, kind: "job", state: "running", label } })).status).toBe(200);
    }
    await hub.until(async () => {
      const body = (await hub.api<{ status: string; sideStatus?: { stories: unknown[] } }>(`/api/sessions/${id}`)).body;
      return body.status === "working" && body.sideStatus?.stories.length === 2;
    }, "zwei Hintergrundläufe im Register, die Session arbeitet");
    /** „Name · Laufzeit“ — die Laufzeit ist eine Zahl mit Einheit. */
    const running = (name: string) => new RegExp(`${name} · \\d+ (?:s|min)`);

    // Liste: der Zustand sagt „arbeitet“, die Marke die Zahl und die Herkunft, die Zeile Name und Laufzeit.
    await app.goto(`${hub.origin}/#/`);
    const card = app.locator(".session-card").filter({ hasText: "Läufe überall sichtbar" });
    await expect(card.locator(".status-label")).toHaveText("arbeitet");
    const mark = card.locator("[data-side=background]");
    await expect(mark).toBeVisible();
    await expect(mark).toContainText("Background Task ×2");
    await expect(mark).toHaveAttribute("data-origin", "agent"); // gemeldet über hubctl activity
    const runs = card.getByTestId("side-runs");
    await expect(runs).toBeVisible();
    await expect(runs).toContainText(running("Build läuft"));
    await expect(runs).toContainText(running("Datei-Beobachter"));
    await expect(runs).not.toContainText("zweite Zeile"); // Name = erste Zeile
    await expect(runs.getByTestId("side-run").first()).toHaveAttribute("title", "Build läuft\nzweite Zeile: npm run build"); // der ganze Text als Tooltip

    // Projektansicht: die Karte des Projekts trägt Marke, „arbeitet“ und die Namen; das andere Projekt nichts.
    await app.locator("[data-testid=overview-switch-btn]", { hasText: "Projekte" }).click();
    await expect(app.locator(".project-card [data-testid=side-marks]")).toHaveCount(1);
    await expect(app.locator(".project-card [data-side=background]")).toContainText("×2");
    await expect(app.locator(".project-card").getByTestId("side-runs")).toContainText(running("arbeitet · Build läuft"));

    // Hosts-Ansicht: dasselbe an der Karte des Hosts.
    await app.locator("[data-testid=overview-switch-btn]", { hasText: "Hosts" }).click();
    await expect(app.locator(".host-card [data-testid=side-marks]")).toHaveCount(1);
    await expect(app.locator(".host-card [data-side=background]")).toContainText("×2");
    await expect(app.locator(".host-card").getByTestId("side-runs")).toContainText(running("arbeitet · Build läuft"));
    await expect(app.locator(".host-card").getByTestId("side-runs")).toContainText(running("Datei-Beobachter"));

    // Handy-Karte: die Session liegt als Fenster ab; der Wechsler zeigt ihre Karte mit Zustand, Marke und Namen.
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await headAction(app, /Als Fenster ablegen/);
    await app.goto(`${hub.origin}/#/`);
    await app.getByRole("button", { name: /Offene Fenster \(1\)/ }).click();
    const windowCard = app.getByRole("dialog", { name: "Fenster" }).locator(".pw-card").filter({ hasText: "Läufe überall sichtbar" }).locator(".pw-card-side");
    await expect(windowCard).toBeVisible();
    await expect(windowCard.locator("[data-side=background]")).toContainText("×2");
    await expect(windowCard.locator("[data-side=background]")).toHaveAttribute("data-origin", "agent");
    await expect(windowCard.getByTestId("side-runs")).toContainText(running("Build läuft"));
    await expect(app.getByRole("dialog", { name: "Fenster" }).locator(".pw-card-state").filter({ hasText: "arbeitet" })).toBeVisible();
  });
});
