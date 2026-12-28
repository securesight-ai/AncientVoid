import { execFile } from "node:child_process";
import { appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Page } from "@playwright/test";
import { test, expect, openQuiet } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import { apiCached, storedOnDevice, underServiceWorker } from "../support/offline.ts";
import { phone } from "../support/phone.ts";

/**
 * EPIC-P117 T117.12 / ADR-0155 §3: die Zweitmeinung in der App — Aktion an einer Antwort und am Diff,
 * Vorschau ist, was gesendet wird, Karte mit Zustand, Abbruch, Herkunft und Ergebnis (fremde Daten),
 * Reload und veralteter Diff; offline der letzte Stand mit Zeitstempel und Versand gesperrt (AC-P117-3, K10).
 * Ziel ist der echte Claude-Adapter mit der Attrappe in der gemessenen Einmalform (T117.10).
 * T117.20: dieselben Fälle laufen im Projekt tablet und desktop (Tags im Suitennamen).
 * T117.22: die offline geöffnete Fläche — nur mit Service Worker erreichbar (eigene Suite unten).
 */
const exec = promisify(execFile);
const AKTION = "Zweitmeinung anfragen";

async function open(app: Page, origin: string, id: string): Promise<void> {
  await app.goto(`${origin}/#/sessions/${id}`);
  await expect(app.locator(".event.assistant").first()).toBeVisible();
}

/** Der erste getrackte Dateipfad des Projekts — eine Änderung daran gehört zum Diff der Session. */
async function ersteDatei(alpha: string): Promise<string> {
  const { stdout } = await exec("git", ["-C", alpha, "ls-files"]);
  return stdout.split("\n").map((f) => f.trim()).find((f) => f !== "")!;
}

test.describe("Zweitmeinung @tablet @desktop", () => {
  test("an einer Antwort: Aktion öffnet den Dialog, nur Adapter mit isolierter Zweitmeinung, Vorschau zeigt was gesendet wird, Senden legt die Karte an die Antwort — Neuladen hält den Zustand", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Wie baue ich die Suche in der Übersicht um?" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);

    const zeile = app.locator(".event.assistant").first();
    await zeile.getByRole("button", { name: AKTION }).click();
    const modal = app.getByTestId("second-opinion-modal");
    await expect(modal).toBeVisible();
    // Nur Ziele mit `isolatedReview` stehen zur Wahl (Claude und der Dummy); Senden gibt es erst nach einer Vorschau.
    const ziele = modal.getByLabel("Ziel der Zweitmeinung");
    expect((await ziele.locator("option").allTextContents()).sort()).toEqual(["Ziel wählen", "claude", "dummy"]);
    await expect(modal.getByRole("button", { name: "Senden" })).toBeDisabled();
    await ziele.selectOption("claude");
    // Eine Ergänzung in eigenen Worten ist ein gewähltes Zusatzteil — die Vorschau zeigt es.
    await modal.getByLabel("Ergänzung (optional)").fill("Bitte auf Randfälle achten.");
    await modal.getByRole("button", { name: "Vorschau" }).click();
    await expect(modal.getByTestId("second-opinion-prompt")).toContainText("Wie baue ich die Suche");
    await expect(modal.getByTestId("second-opinion-prompt")).toContainText("Bitte auf Randfälle achten.");
    await expect(modal.getByText("Bytes")).toBeVisible();
    await modal.getByRole("button", { name: "Senden" }).click();
    await expect(modal).toHaveCount(0);

    const karte = zeile.getByTestId("second-opinion-card");
    await expect(karte).toHaveAttribute("data-state", "fertig", { timeout: 15_000 });
    await expect(karte).toContainText("claude · Standardmodell");
    await karte.getByRole("button", { name: "Ergebnis lesen" }).click();
    // Das Ergebnis ist fremde Antwort: Text, nicht Anweisung — und nicht die Antwort der Quelle.
    await expect(karte.getByTestId("second-opinion-result")).toContainText("Zweitmeinung (Stub)");

    await app.reload();
    const nach = app.locator(".event.assistant").first().getByTestId("second-opinion-card");
    await expect(nach).toHaveAttribute("data-state", "fertig");
    await expect(nach).toContainText("claude · Standardmodell");
  });

  test("am Diff: Aktion in der Diff-Leiste; ein veralteter Diff zeigt „Stand veraltet“ und sperrt Senden", async ({ app, hub }) => {
    await exec("git", ["-C", hub.alpha, "config", "user.email", "e2e@ancientvoid.local"]);
    await exec("git", ["-C", hub.alpha, "config", "user.name", "ancientvoid e2e"]);
    const id = await hub.createSession({ adapter: "claude", workspaceMode: "direct", prompt: "Ändere die Suche" });
    // Auf das Zugende warten, nicht nur auf die Antwort: mit ihm lädt die Ansicht den Diff neu — endet der Zug erst
    // nach dem Commit unten, zeigt sie den neuen Stand und ist zu Recht nicht veraltet.
    await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug fertig");
    // Zwei Änderungen nach dem Start der Session: eine wird später committet, die andere bleibt stehen.
    const datei = await ersteDatei(hub.alpha);
    await appendFile(join(hub.alpha, datei), `\nso-a ${id}\n`);
    await writeFile(join(hub.alpha, "so-b.txt"), "zweite Änderung\n");
    await exec("git", ["-C", hub.alpha, "add", "so-b.txt"]);
    await open(app, hub.origin, id);
    await app.locator(".subtabs-wrap").getByRole("button", { name: /^Änderungen/ }).click();
    const diff = app.getByTestId("diff-review");
    await expect(diff).toBeVisible();

    await diff.getByRole("button", { name: AKTION }).click();
    const modal = app.getByTestId("second-opinion-modal");
    await modal.getByLabel("Ziel der Zweitmeinung").selectOption("claude");
    // Der Diff stand beim Laden auf HEAD A; jetzt wird ein Teil committet — der Rest bleibt, der Diff existiert weiter.
    await exec("git", ["-C", hub.alpha, "commit", "-q", "-m", "so-a", "--", datei]);
    await modal.getByRole("button", { name: "Vorschau" }).click();
    await expect(modal.getByText("Stand veraltet")).toBeVisible();
    await expect(modal.getByRole("button", { name: "Senden" })).toBeDisabled();
  });

  test("offline: letzter Stand mit Zeitstempel, Senden und Abbruch gesperrt — online ist der Auftrag abbrechbar", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "claude", prompt: "Prüfe die Suche SO_TRAEGE" });
    await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
    await open(app, hub.origin, id);
    const zeile = app.locator(".event.assistant").first();
    await zeile.getByRole("button", { name: AKTION }).click();
    const modal = app.getByTestId("second-opinion-modal");
    await modal.getByLabel("Ziel der Zweitmeinung").selectOption("claude");
    await modal.getByRole("button", { name: "Vorschau" }).click();
    await modal.getByRole("button", { name: "Senden" }).click();
    const karte = zeile.getByTestId("second-opinion-card");
    await expect(karte).toHaveAttribute("data-state", "gestartet");

    await app.context().setOffline(true);
    await expect(karte).toContainText("Zuletzt gespeicherter Stand von");
    await expect(karte.getByRole("button", { name: "Auftrag abbrechen" })).toBeDisabled();
    await zeile.getByRole("button", { name: AKTION }).click();
    await expect(modal.getByRole("button", { name: "Vorschau" })).toBeDisabled();
    await expect(modal.getByRole("button", { name: "Senden" })).toBeDisabled();
    await expect(modal.getByText("Offline — Senden ist gesperrt.")).toBeVisible();

    await app.context().setOffline(false);
    await modal.getByRole("button", { name: "Schließen" }).click();
    await karte.getByRole("button", { name: "Auftrag abbrechen" }).click();
    await expect(karte).toHaveAttribute("data-state", "abgebrochen", { timeout: 15_000 });
  });

  /**
   * EPIC-P117 T117.22 (ADR-0155 §5, K10, AC-P117-3): die zweite Lage von „offline“ — die Fläche wird offline
   * geöffnet, statt dass die Verbindung unter ihr ausfällt (Erkenntnis 6 der Retro). Die geht nur mit Service
   * Worker: ohne seinen Cache zeigt die Übersicht ohne Verbindung „Failed to fetch“ und „lade…“.
   */
  test.describe("offline geöffnet (T117.22)", () => {
    // Muster `workspace.spec.ts` „Offline (K10, T8.2)“: der Offline-Stand kommt aus dem Service Worker, den die Handy-Läufe blockieren.
    test.skip(phone.active, "braucht den Service Worker, den die Handy-Läufe blockieren");
    test.use({ serviceWorkers: "allow" });
    // Hülle, Worker-Cache und zwei Offline-Phasen: lokal 12–19 s bei Last 20–30 — das Standardlimit (45 s) lässt auf geteilten Runnern wenig Raum.
    test.describe.configure({ timeout: 90_000 });

    /** Online angelegt und gelesen: eine Quelle mit erster Antwort unter dem Service Worker und ein laufender Auftrag — der Stand, der offline stehen bleibt. */
    async function laufenderAuftrag(app: Page, hub: TestHub): Promise<string> {
      const id = await hub.createSession({ adapter: "claude", prompt: "Prüfe die Suche SO_TRAEGE" });
      await hub.until(async () => (await hub.events(id)).some((e) => e.type === "assistant"), "erste Antwort");
      await open(app, hub.origin, id);
      await underServiceWorker(app);
      await expect(app.locator(".event.assistant").first()).toBeVisible();
      const modal = app.getByTestId("second-opinion-modal");
      await app.locator(".event.assistant").first().getByRole("button", { name: AKTION }).click();
      await modal.getByLabel("Ziel der Zweitmeinung").selectOption("claude");
      await modal.getByRole("button", { name: "Vorschau" }).click();
      await modal.getByRole("button", { name: "Senden" }).click();
      await expect(app.locator(".event.assistant").first().getByTestId("second-opinion-card")).toHaveAttribute("data-state", "gestartet");
      await storedOnDevice(app, id, "session.second_opinion");
      return id;
    }

    /** Die Karte der Quelle in der Übersicht — nicht die des technischen Ziels, die einen Rückverweis trägt. */
    const quelle = (app: Page) => app.locator(".session-card").filter({ hasText: "Prüfe die Suche" }).filter({ hasNot: app.locator(".session-handover-mark") });

    /** Die Zeit gehört zum Stand, nicht zur Uhr des Geräts: die Uhrzeit im Text ist nicht später als der Offline-Gang. */
    async function zeitDesStands(text: string, vorOffline: number): Promise<void> {
      const hhmmss = /(\d{2}):(\d{2}):(\d{2})/.exec(text);
      expect(hhmmss).not.toBeNull();
      const als = new Date(vorOffline);
      als.setHours(Number(hhmmss![1]), Number(hhmmss![2]), Number(hhmmss![3]), 0);
      expect(als.getTime()).toBeLessThanOrEqual(vorOffline + 1000);
    }

    test("offline geöffnet: die Übersicht kommt aus dem Cache, die Session zeigt den letzten Stand mit Zeitstempel und sperrt den Abbruch, der offline geöffnete Dialog sperrt Vorschau und Senden — online ist der Auftrag abbrechbar (ADR-0155 §5, AC-P117-3)", async ({ app, hub }) => {
      const id = await laufenderAuftrag(app, hub);
      const auftraege = async () => (await hub.events(id)).filter((e) => e.payload.kind === "session.second_opinion").length;
      const basis = await auftraege();
      await app.goto(`${hub.origin}/#/`);
      await openQuiet(app);
      await apiCached(app, ["/api/sessions", "/api/fleet"]);

      // Die Verbindung fällt, dann wird die Session geöffnet — aus einer Übersicht, die nur noch aus dem Cache kommt.
      const vorOffline = Date.now();
      await app.context().setOffline(true);
      await expect(app.getByTestId("badge-refresh")).toContainText("Daten vom");
      await openQuiet(app);
      await quelle(app).locator(".session-open").click();
      await expect(app).toHaveURL(new RegExp(`#/sessions/${id}`));
      const zeile = app.locator(".event.assistant").first();
      const karte = zeile.getByTestId("second-opinion-card");
      const stand = karte.getByTestId("second-opinion-offline");
      await expect(karte).toHaveAttribute("data-state", "gestartet");
      // Die Zeit gehört zum Stand, nicht zur Uhr des Geräts: nicht später als der Offline-Gang.
      await expect(stand).toContainText("Zuletzt gespeicherter Stand von");
      await zeitDesStands((await stand.textContent()) ?? "", vorOffline);
      await expect(karte.getByRole("button", { name: "Auftrag abbrechen" })).toBeDisabled();

      // Der Dialog wird offline geöffnet: er sperrt Vorschau und Senden und sagt es — nichts wirkt auf ein Ziel.
      await zeile.getByRole("button", { name: AKTION }).click();
      const modal = app.getByTestId("second-opinion-modal");
      await expect(modal.getByText("Offline — Senden ist gesperrt.")).toBeVisible();
      await expect(modal.getByRole("button", { name: "Vorschau" })).toBeDisabled();
      await expect(modal.getByRole("button", { name: "Senden" })).toBeDisabled();
      expect(await auftraege(), "offline ist nichts verbucht").toBe(basis);

      await app.context().setOffline(false);
      await modal.getByRole("button", { name: "Schließen" }).click();
      await karte.getByRole("button", { name: "Auftrag abbrechen" }).click();
      await expect(karte).toHaveAttribute("data-state", "abgebrochen", { timeout: 15_000 });
    });

    test("offline neu geladen: die Session zeigt die Karte mit letztem Stand und Zeitstempel, Abbruch und Dialog sind gesperrt (ADR-0155 §5, AC-P117-3)", async ({ app, hub }) => {
      const id = await laufenderAuftrag(app, hub);
      // Der Stand der Projektion im Worker-Cache ist es, den der Kaltstart ohne Verbindung vorfindet.
      await apiCached(app, [`/api/sessions/${id}/second-opinion`]);
      const vorOffline = Date.now();
      await app.context().setOffline(true);
      // Kaltstart ohne Verbindung (Muster `workspace.spec.ts`): Hülle und Verlauf kommen aus dem Cache.
      await app.reload();
      const zeile = app.locator(".event.assistant").first();
      await expect(zeile).toBeVisible();
      const karte = zeile.getByTestId("second-opinion-card");
      const stand = karte.getByTestId("second-opinion-offline");
      await expect(karte).toHaveAttribute("data-state", "gestartet");
      await expect(stand).toContainText("Zuletzt gespeicherter Stand von");
      // Auch aus dem Cache: die Zeit der Speicherung, nicht die des Lesens nach dem Neuladen.
      await zeitDesStands((await stand.textContent()) ?? "", vorOffline);
      await expect(karte.getByRole("button", { name: "Auftrag abbrechen" })).toBeDisabled();
      await zeile.getByRole("button", { name: AKTION }).click();
      const modal = app.getByTestId("second-opinion-modal");
      await expect(modal.getByText("Offline — Senden ist gesperrt.")).toBeVisible();
      await expect(modal.getByRole("button", { name: "Vorschau" })).toBeDisabled();
      await expect(modal.getByRole("button", { name: "Senden" })).toBeDisabled();
    });
  });
});
