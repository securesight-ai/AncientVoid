import { test, expect, openHead } from "../support/fixtures.ts";

/**
 * Übergabe aus der Karte (ADR-0039, Nutzerwunsch 2026-11-28): dasselbe
 * zentrierte Modal wie „Neue Session“ (BUG-0291) mit Titel + ✕ und dem
 * Hub-Entwurf schon im Textfeld. Vorher war die Übergabe ein Blatt im
 * Karten-DOM: Die Tiefenebene (T86.3) gibt .app-page einen Transform,
 * damit saß das Blatt in .app-pages Stapelzusammenhang UNTER dem Dock —
 * Klicks auf „Abbrechen“/„Übergeben“ trafen den Dock, die Hinterlegung
 * deckte nur die App-Spalte. Das Modal hängt deshalb als Body-Portal
 * (Muster Anhang-Ansicht) über allem.
 */
test.describe("Übergabe-Modal aus der Karte", () => {
  // Endlos laufende Quelle: das Modal muss auch bei einlaufenden Events
  // klickbar und ruhig bleiben (Nutzerfund: „flackert alles“).
  test.use({ hubOptions: { dummyEventsPerSecond: 10, dummyAutoStop: 0 } });

  test("sieht aus wie „Neue Session“, Entwurf steht im Textfeld, Knöpfe sind klickbar", async ({ app, hub }) => {
    const sourceId = await hub.createSession({ adapter: "dummy", prompt: "Kartenübergabe Wanderstab" });
    const card = app.locator(".session-card").filter({ hasText: "Kartenübergabe" }).first();
    await expect(card).toBeVisible();
    await card.locator(".row-menu-btn").click();
    await card.getByRole("menuitem", { name: "Übergeben…" }).click();

    const modal = app.getByRole("dialog", { name: "Session übergeben" });
    await expect(modal).toBeVisible();
    // Dasselbe Aussehen wie das Neue-Session-Modal: zentriert, Kopf mit Titel und ✕.
    await expect(modal).toHaveClass(/ui-sheet--modal/);
    await expect(modal.locator(".new-session-modal-head h3")).toHaveText("Session übergeben");
    await expect(modal.getByRole("button", { name: "Schließen" })).toBeVisible();
    // Der Übergabetext steht schon im Textfeld — gesichtet und editierbar, nichts tippen.
    await expect(modal.getByLabel("Übergabetext")).toHaveValue(/Kartenübergabe Wanderstab/);
    await expect(modal.getByLabel("Übergabetext")).toHaveValue(new RegExp(`Quell-Session: ${sourceId}`));
    // Die Hinterlegung deckt das ganze Fenster (vorher: nur die App-Spalte).
    const covered = await app.locator(".ui-sheet-backdrop").evaluate((b) => {
      const r = b.getBoundingClientRect();
      return r.left === 0 && r.top === 0 && Math.abs(r.width - window.innerWidth) < 1 && Math.abs(r.height - window.innerHeight) < 1;
    });
    expect(covered, "Hinterlegung deckt das ganze Fenster").toBe(true);

    // Ein echter Klick während laufender Events — vorher: Timeout, weil der
    // Dock („Mehr“) die Knopfleiste überdeckte. Klickbarkeit ist die Regression.
    await modal.getByRole("button", { name: "Abbrechen", exact: true }).click();
    await expect(modal).toBeHidden();
  });

  test("Esc und ✕ schließen das Modal, die Karte bleibt", async ({ app, hub }) => {
    await hub.createSession({ adapter: "dummy", prompt: "EscProbe Übergabe" });
    const card = app.locator(".session-card").filter({ hasText: "EscProbe" }).first();
    await expect(card).toBeVisible();
    await card.locator(".row-menu-btn").click();
    await card.getByRole("menuitem", { name: "Übergeben…" }).click();
    const modal = app.getByRole("dialog", { name: "Session übergeben" });
    await expect(modal).toBeVisible();
    await app.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    await card.locator(".row-menu-btn").click();
    await card.getByRole("menuitem", { name: "Übergeben…" }).click();
    await expect(modal).toBeVisible();
    await modal.getByRole("button", { name: "Schließen" }).click();
    await expect(modal).toBeHidden();
    await expect(card).toBeVisible();
  });

  test("Übergeben wählt das Ziel, parkt die Quelle und öffnet die neue Session", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy", prompt: "Wanderstab final" });
    const card = app.locator(".session-card").filter({ hasText: "Wanderstab final" }).first();
    await expect(card).toBeVisible();
    await card.locator(".row-menu-btn").click();
    await card.getByRole("menuitem", { name: "Übergeben…" }).click();

    const modal = app.getByRole("dialog", { name: "Session übergeben" });
    await expect(modal).toBeVisible();
    await expect(modal.getByLabel("Übergabetext")).toHaveValue(/Wanderstab final/);
    await modal.getByLabel("Ziel-Provider").selectOption("opencode");
    await modal.getByRole("button", { name: "Übergeben", exact: true }).click();

    // Der Hub verzeichnet die Übergabe an der Quelle (und parkt sie).
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload.kind === "session.handover_out"), "Übergabe verzeichnet");
    // Das Modal ist zu, die neue Session ist offen.
    await expect(modal).toBeHidden();
    await expect(app.locator(".session-live").first()).toBeVisible();
    // EPIC-P119 T119.5: eine einfache Übergabe ist keine Führung — kein Banner „Führung: führt.“,
    // der Quellverweis steht unter „Fortgesetzt aus“ im aufgeklappten Kopf.
    await expect(app.getByTestId("lead-banner")).toHaveCount(0);
    const rueckverweis = (await openHead(app)).getByRole("link", { name: "Quell-Session öffnen" });
    await expect(rueckverweis).toHaveAttribute("href", new RegExp(`#/sessions/${id}`), { timeout: 15_000 });
    await expect(rueckverweis).toContainText("Wanderstab final");
    await rueckverweis.click();
    await expect(app).toHaveURL(new RegExp(`#/sessions/${id}$`));
    await expect(app.locator(".head-name b").first()).toContainText("Wanderstab final");
  });
});

/**
 * BUG-0426: „Quell-Session öffnen“ (↪ im Kopf) nach einer Übergabe führt auf die Quelle. Ist die Quelle
 * gelöscht, darf das nicht stumm in der Übersicht enden (vorher: Adresse der toten Session,
 * nichts zu sehen) — die Übersicht sagt es und bietet den Weg zurück.
 */
test.describe("Rückverweis auf eine gelöschte Quelle", () => {
  test("meldet die gelöschte Session statt sie zu verschweigen, „Zur Übersicht“ räumt die Meldung weg", async ({ app, hub }) => {
    const quelle = await hub.createSession({ adapter: "dummy", prompt: "Wanderstab ohne Quelle", workspaceMode: "direct" });
    const card = app.locator(".session-card").filter({ hasText: "Wanderstab ohne Quelle" }).first();
    await expect(card).toBeVisible();
    await card.locator(".row-menu-btn").click();
    await card.getByRole("menuitem", { name: "Übergeben…" }).click();
    const modal = app.getByRole("dialog", { name: "Session übergeben" });
    await modal.getByLabel("Ziel-Provider").selectOption("opencode");
    await modal.getByRole("button", { name: "Übergeben", exact: true }).click();
    await expect(modal).toBeHidden();
    expect((await hub.api(`/api/sessions/${quelle}`, { method: "DELETE", body: {} })).status).toBe(204);

    await app.reload();
    // EPIC-P119 T119.5: der Rückverweis einer einfachen Übergabe steht im aufgeklappten Kopf, nicht das Führungsbanner.
    await expect(app.getByTestId("lead-banner")).toHaveCount(0);
    const link = (await openHead(app)).getByRole("link", { name: "Quell-Session öffnen" });
    await expect(link).toHaveAttribute("href", new RegExp(`#/sessions/${quelle}`), { timeout: 15_000 });
    await link.click();

    const note = app.getByTestId("missing-session-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("gibt es nicht mehr");
    // Die Adresse zeigt weiterhin auf die angeforderte Session — die Meldung erklärt, warum dort nichts ist.
    await expect(app).toHaveURL(new RegExp(`#/sessions/${quelle}`));
    await note.getByRole("button", { name: "Zur Übersicht" }).click();
    await expect(note).toHaveCount(0);
    await expect(app).toHaveURL(/#\/$/);
  });

  test("meldet „konnte nicht geladen werden“ mit „Erneut versuchen“, wenn der Hub die Session nicht liefert", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy", prompt: "Nicht ladbar", workspaceMode: "direct" });
    await app.route(`**/api/sessions/${id}`, (route) => route.abort("connectionreset"), { times: 1 });
    await app.goto(`${hub.origin}/#/sessions/${id}`);

    const note = app.getByTestId("missing-session-note");
    await expect(note).toBeVisible();
    // Kein 404: die Session existert — eine gelöschte würde die Oberfläche hier behaupten.
    await expect(note).toContainText("konnte nicht geladen werden");
    await expect(note).not.toContainText("gibt es nicht mehr");
    await expect(note.getByRole("button", { name: "Erneut versuchen" })).toBeVisible();
  });
});
