/**
 * EPIC-P110 T110.9 (AC-P110-1 bis -4): das Netz-Cockpit in der PWA — vier synthetische Hosts, ein voller
 * Mount, ein toter Backup-Stempel: Ampel, „seit wann“, der Host-Filter über die Reiter, Dienste mit Filter,
 * Backups nach Zustand und die Datenorte als Menschenfläche.
 *
 * Die Berichte sind gestellt (`route.fulfill`): Der Test-Hub misst seinen eigenen Rechner und hat keinen
 * Netz-Sammler — hier zählt, was die Oberfläche aus einem Bericht macht, nicht wie er entsteht (das prüfen
 * die Hub-Tests unter apps/hub/test/features/netz).
 */
import type { Page } from "@playwright/test";
import { test, expect, dockGo } from "../support/fixtures.ts";
import type { NetzDiensteReport, NetzDatenorteReport, NetzStateReport } from "@ancientvoid/contracts";

const STD = 3_600_000;
/** Die Zeiten liegen Stunden bis Tage zurück; die Uhr der PWA ist die echte. */
const vor = (stunden: number): string => new Date(Date.now() - stunden * STD).toISOString();

const ZUSTAND: NetzStateReport = {
  generatedAt: vor(0),
  truncated: 0,
  fehlendeQuellen: ["peers", "stempel"],
  hosts: [
    {
      id: "omarchy",
      label: "omarchy",
      warumd: "30_hosts/omarchy.md",
      error: null,
      level: "crit",
      disks: [{ mount: "/", usedPercent: 96.4 }],
      swapUsedPercent: 12,
      backups: [{ id: "heim-lokal", lastOk: null }],
      alarms: [
        { kind: "disk_used", level: "crit", subject: "/", since: vor(50) },
        { kind: "backup_stale", level: "crit", subject: "heim-lokal", since: vor(30) },
      ],
      truncated: 0,
    },
    {
      id: "hivemind",
      label: "hivemind",
      warumd: null,
      error: null,
      level: "warn",
      disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }],
      swapUsedPercent: null,
      backups: [],
      alarms: [{ kind: "disk_used", level: "warn", subject: "/srv", since: vor(5) }],
      truncated: 0,
    },
    {
      id: "evox2",
      label: "evox2",
      warumd: null,
      error: "keine Antwort seit 300 s",
      level: "crit",
      disks: [],
      swapUsedPercent: 84,
      backups: [],
      alarms: [{ kind: "swap_used", level: "crit", subject: "swap", since: vor(24) }],
      truncated: 0,
    },
    {
      id: "nas",
      label: "NAS",
      warumd: "30_hosts/nas.md",
      error: null,
      level: "crit",
      disks: [{ mount: "/volume1", usedPercent: 30 }],
      swapUsedPercent: null,
      backups: [{ id: "nas-nacht", lastOk: vor(9 * 24) }, { id: "nas-archiv", lastOk: vor(2) }],
      alarms: [{ kind: "backup_stale", level: "crit", subject: "nas-nacht", since: vor(7 * 24) }],
      truncated: 0,
    },
  ],
};

const DIENSTE: NetzDiensteReport = {
  truncated: 0,
  fehlendeQuellen: [],
  hosts: [
    {
      id: "omarchy",
      label: "omarchy",
      gesammeltUm: vor(1),
      fehler: null,
      raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, seit: vor(240) }],
      truncated: 0,
      dienste: [
        { id: "tot.service", art: "unit", name: "Tot", status: "failed", seit: vor(3), ramMb: null, cpuPercent: null, soll: null },
        { id: "web.service", art: "unit", name: "Webserver", status: "running", seit: vor(200), ramMb: 84, cpuPercent: 1, soll: "Web" },
        { id: "keller", art: "container", name: "Keller-Docker", status: "stopped", seit: vor(70), ramMb: null, cpuPercent: null, soll: null },
      ],
    },
    { id: "hivemind", label: "hivemind", gesammeltUm: null, fehler: "Version zu alt — Hub auf diesem Host aktualisieren", dienste: [], raid: [], truncated: 0 },
    { id: "evox2", label: "evox2", gesammeltUm: null, fehler: "noch kein Abzug", dienste: [], raid: [], truncated: 0 },
    { id: "nas", label: "NAS", gesammeltUm: vor(1), fehler: null, dienste: [], raid: [], truncated: 0 },
  ],
};

const DATENORTE: NetzDatenorteReport = {
  stand: "2026-12-28",
  quelle: "20_systems/network/SSOT-Netz.md",
  klasse: null,
  fehlendeQuellen: [],
  orte: [
    {
      id: "vault",
      host: "omarchy",
      klasse: "heiss",
      pfad: "/home/user/vault",
      zugriff: "Obsidian",
      geraet: null,
      warumd: "30_hosts/omarchy.md",
      ist: { existiert: true, bytes: 1.4 * 10 ** 9, geaendertUm: vor(1), backup: { id: "heim-vault", pfad: "/srv/backups/vault", taktSec: 86_400, verifizierung: "Restore-Test", lastOk: vor(5) } },
    },
    { id: "archiv", host: "nas", klasse: "kalt", pfad: "/srv/archiv", zugriff: "SMB", geraet: "volume1", warumd: null, ist: { existiert: null, bytes: null, geaendertUm: null, backup: null } },
  ],
};

/** Stellt die drei Berichte bereit; was fehlt, antwortet der Hub (501 ohne Netz-Dienst). */
async function stellBereit(app: Page, berichte: { zustand?: NetzStateReport; dienste?: NetzDiensteReport; datenorte?: NetzDatenorteReport }): Promise<void> {
  if (berichte.zustand) await app.route("**/api/netz/state", (route) => route.fulfill({ json: berichte.zustand }));
  if (berichte.dienste) await app.route("**/api/netz/dienste", (route) => route.fulfill({ json: berichte.dienste }));
  if (berichte.datenorte) await app.route("**/api/netz/datenorte*", (route) => route.fulfill({ json: berichte.datenorte }));
}

const hostFilter = (app: Page) => app.getByLabel("Host", { exact: true });
const reiter = (app: Page, name: string) => app.getByRole("tab", { name, exact: true });

test.describe("Netz-Cockpit (EPIC-P110) @desktop", () => {
  test("AC-P110-1: vier Hosts mit Ampel, ein Mount über 90 % ist rot mit „seit wann“, fehlende Quellen stehen oben", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND });
    await dockGo(app, "Netz");
    await expect(app).toHaveURL(/#\/netz$/);
    const karten = app.getByTestId("netz-host");
    await expect(karten).toHaveCount(4);
    await expect(karten.nth(0)).toHaveAttribute("data-level", "crit");
    await expect(karten.nth(0)).toContainText("Platte voll");
    await expect(karten.nth(0)).toContainText("96 %");
    await expect(karten.nth(0)).toContainText(/seit \d+ d/);
    await expect(karten.nth(1)).toHaveAttribute("data-level", "warn");
    // Was nicht gelesen wurde, steht da — „nicht gemeldet“ statt 0.
    await expect(karten.nth(2)).toContainText("keine Antwort seit 300 s");
    await expect(app.getByTestId("netz-fehlende-quellen")).toContainText("Hosts mit eigenem Hub");
    // Der Warum-Link führt in die Notiz des Hosts — nur wo die Soll-Datei ihn nennt.
    await expect(karten.nth(0).getByTestId("netz-warum")).toHaveAttribute("href", "#/notizen/datei/30_hosts/omarchy.md");
    await expect(karten.nth(1).getByTestId("netz-warum")).toHaveCount(0);
  });

  test("ein Klick auf einen Fehler öffnet „Neue Session“ mit Analyse-Auftrag; ein zweiter ersetzt ihn", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND, dienste: DIENSTE });
    await dockGo(app, "Netz");
    const auftrag = app.locator(".composer-input");
    await app.getByTestId("netz-host").nth(1).getByTestId("netz-analysieren").click();
    await expect(app).toHaveURL(/#\/neu$/);
    await expect(auftrag).toHaveValue(/Bugfix-Analyse[\s\S]*hivemind[\s\S]*Platte voll[\s\S]*\/srv/);
    await app.evaluate(() => (location.hash = "#/netz/dienste"));
    await app.getByTestId("netz-dienst").getByTestId("netz-analysieren").click();
    await expect(auftrag).toHaveValue(/tot\.service/);
    await expect(auftrag).not.toHaveValue(/\/srv/);
  });

  test("der Host-Filter wählt einen Host, gilt auf jedem Reiter und übersteht einen Reload (P66)", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND });
    await dockGo(app, "Netz");
    await hostFilter(app).selectOption("nas");
    await expect(app.getByTestId("netz-host")).toHaveCount(1);
    await expect(app.getByTestId("netz-host")).toContainText("NAS");
    await reiter(app, "Backups").click();
    await expect(app).toHaveURL(/#\/netz\/backups$/);
    await expect(app.getByTestId("netz-backup")).toHaveCount(2);
    await app.reload();
    await expect(app.getByTestId("netz-backup")).toHaveCount(2);
    await expect(hostFilter(app)).toHaveValue("nas");
    // Der Reiter steht in der Adresse: ein Laden öffnet ihn wieder.
    await reiter(app, "Übersicht").click();
    await expect(app).toHaveURL(/#\/netz$/);
    await expect(hostFilter(app)).toHaveValue("nas");
  });

  test("AC-P110-4: ein Stempel älter als das Zweifache des Takts ist veraltet; der Zustandsfilter zeigt ihn allein", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND });
    await dockGo(app, "Netz");
    await reiter(app, "Backups").click();
    const zeilen = app.getByTestId("netz-backup");
    await expect(zeilen).toHaveCount(3);
    await expect(zeilen.filter({ hasText: "nas-nacht" })).toHaveAttribute("data-zustand", "veraltet");
    await expect(zeilen.filter({ hasText: "nas-archiv" })).toHaveAttribute("data-zustand", "ok");
    // Kein Stempel ist nicht „läuft“.
    await expect(zeilen.filter({ hasText: "heim-lokal" })).toHaveAttribute("data-zustand", "veraltet");
    await app.getByRole("group", { name: "Zustand", exact: true }).getByRole("button", { name: "veraltet", exact: true }).click();
    await expect(zeilen).toHaveCount(2);
    await expect(zeilen.filter({ hasText: "nas-archiv" })).toHaveCount(0);
  });

  test("AC-P110-3: Dienste je Host mit Zustand, „seit wann“ und Soll-Name; Status und Wortsuche filtern", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND, dienste: DIENSTE });
    await dockGo(app, "Netz");
    await reiter(app, "Dienste").click();
    const zeilen = app.getByTestId("netz-dienst");
    await expect(zeilen).toHaveCount(3);
    await expect(zeilen.nth(0)).toHaveAttribute("data-status", "failed");
    await expect(zeilen.nth(0)).toContainText("fehlgeschlagen");
    await expect(zeilen.nth(1)).toContainText("im Soll: Web");
    await expect(zeilen.nth(1)).toContainText("84 MB");
    // Ein Host ohne Abzug sagt warum, statt eine leere Liste zu behaupten.
    await expect(app.getByTestId("netz-dienste-host").filter({ hasText: "hivemind" })).toContainText("Version zu alt");
    await app.getByRole("group", { name: "Status", exact: true }).getByRole("button", { name: "fehlgeschlagen", exact: true }).click();
    await expect(zeilen).toHaveCount(1);
    await expect(zeilen).toContainText("tot.service");
    await app.getByRole("group", { name: "Status", exact: true }).getByRole("button", { name: "alle", exact: true }).click();
    await app.getByLabel("Dienst suchen", { exact: true }).fill("docker");
    await expect(zeilen).toHaveCount(1);
    await expect(zeilen).toContainText("keller");
  });

  test("Hardware: Platten je Mount — ab 80 % gelb, ab 90 % rot —, RAID aus dem Abzug; SMART ehrlich als noch nicht erhoben", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND, dienste: DIENSTE });
    await dockGo(app, "Netz");
    await reiter(app, "Hardware").click();
    const karten = app.getByTestId("netz-hardware");
    await expect(karten).toHaveCount(4);
    const balken = karten.nth(0).locator(".netz-bar");
    await expect(balken).toHaveAttribute("data-level", "crit");
    await expect(karten.nth(1).locator(".netz-bar").nth(0)).toHaveAttribute("data-level", "ok");
    await expect(karten.nth(1).locator(".netz-bar").nth(1)).toHaveAttribute("data-level", "warn");
    await expect(karten.nth(0)).toContainText("md2 (raid1): 1 von 2 Platten aktiv");
    await expect(karten.nth(3)).toContainText("Kein RAID gemeldet.");
    await expect(app.getByText("SMART-Werte der Platten erhebt der Hub noch nicht.")).toBeVisible();
  });

  test("AC-P110-2: Datenorte sind Menschenfläche — ohne Recht sagt die Seite den Grund, mit Liste Soll × Ist", async ({ app }) => {
    let recht = false;
    await stellBereit(app, { zustand: ZUSTAND });
    await app.route("**/api/netz/datenorte*", (route) =>
      route.fulfill(recht ? { json: DATENORTE } : { status: 403, json: { error: "nur für Menschen" } }),
    );
    await dockGo(app, "Netz");
    await reiter(app, "Datenorte").click();
    await expect(app.getByText("Netz nicht lesbar: nur für Menschen")).toBeVisible();
    // Mit Recht: der Wechsel weg und zurück liest neu.
    recht = true;
    await reiter(app, "Übersicht").click();
    await reiter(app, "Datenorte").click();
    const orte = app.getByTestId("netz-ort");
    await expect(orte).toHaveCount(2);
    await expect(orte.nth(0)).toContainText("/home/user/vault");
    await expect(orte.nth(0)).toContainText("vor 5 h");
    await expect(orte.nth(1)).toContainText("kein Backup genannt");
    await expect(orte.nth(0).getByTestId("netz-warum")).toHaveAttribute("href", "#/notizen/datei/30_hosts/omarchy.md");
  });

  test("Träume: Befunde und Protokoll; ein wartendes Vorhaben führt zu den Freigaben, ungeprüfte Hosts stehen da", async ({ app }) => {
    await stellBereit(app, { zustand: ZUSTAND });
    await app.route("**/api/netz/traum", (route) =>
      route.fulfill({
        json: {
          generatedAt: vor(0),
          befunde: [{ reihe: "drift", host: "omarchy", stufe: "warn", gegenstand: "/daten", befund: "steht in /etc/fstab, ist aber nicht eingehängt", vorschlag: null }],
          truncated: 0,
          ohneNachtlauf: ["nas"],
          meldungen: [],
        },
      }),
    );
    await app.route("**/api/netz/traeume", (route) =>
      route.fulfill({ json: { laeufe: [], aktionen: [{ datum: "2026-12-28", zeit: vor(2), art: "datei-loeschen", ziel: "/mnt/a.tgz", ausloeser: "freigabe", zustand: "pending", ausgabe: "" }] } }),
    );
    await dockGo(app, "Netz");
    await reiter(app, "Träume").click();
    await expect(app).toHaveURL(/#\/netz\/traeume$/);
    await expect(app.getByTestId("netz-befund")).toContainText("Konfig-Drift");
    await expect(app.getByText("Ohne nächtliche Prüfung, also ungeprüft statt sauber: nas")).toBeVisible();
    await expect(app.getByTestId("netz-aktion")).toContainText("Datei löschen");
    await expect(app.getByTestId("netz-aktion").getByRole("link", { name: "wartet auf Freigabe" })).toHaveAttribute("href", "#/freigaben");
  });

  test("ohne Netz-Dienst sagt die Seite den Grund des Hubs statt einer leeren Liste", async ({ app }) => {
    await app.route("**/api/netz/state", (route) => route.fulfill({ status: 501, json: { error: "Netz-Cockpit ist nicht eingerichtet" } }));
    await dockGo(app, "Netz");
    await expect(app.getByTestId("netz-page").getByRole("alert")).toContainText("Netz-Cockpit ist nicht eingerichtet");
    await expect(app.getByTestId("netz-host")).toHaveCount(0);
  });
});
