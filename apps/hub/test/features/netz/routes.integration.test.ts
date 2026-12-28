/**
 * EPIC-P110 T110.7 (ADR-0154): GET /api/netz/state über die echte Composition — vier synthetische Hosts
 * aus hostmetrics (Sammler gefälscht, Verlauf im Speicher), Soll aus der Datei im Paket, K5.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import { NetzDatenorteReport, NetzDiensteReport, NetzStateReport, type HostMetricPoint, type NetzDatenorte } from "@ancientvoid/contracts";
import { ABZUG } from "../../support/netz-abzug.ts";
import { createNetzAbzugSammler, type NetzAbzugSammler } from "../../../src/features/netz/application/sammler.ts";
import type { NetzQuelle, NetzResticPort, NetzSoll } from "../../../src/features/netz/application/ports.ts";
import { createResticPort } from "../../../src/features/netz/infrastructure/restic.ts";
import { liesAbzug } from "../../../src/features/netz/infrastructure/abzug.ts";
import { createSqliteNetzStore } from "../../../src/features/netz/infrastructure/sqlite-netz-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireNetz } from "../../../src/composition/netz.ts";
import { packagedSoll, sollAusDatenorte } from "../../../src/features/netz/infrastructure/datenorte.ts";
import type { NetzFeature } from "../../../src/features/netz/index.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { createHostMetricsService, type HostMetricsService } from "../../../src/features/hostmetrics/application/service.ts";
import { HostMetricsHistoryStore } from "../../../src/features/hostmetrics/infrastructure/history.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

const JETZT = Date.parse("2026-12-16T12:00:00.000Z");
const STD = 3_600_000;
const MIN = 60_000;
const GIB = 2 ** 30;
const iso = (ms: number): string => new Date(ms).toISOString();

const platte = (mount: string, prozent: number): HostMetricPoint => ({ key: `fs:${mount}:used_percent`, group: "disk", device: mount, label: "Belegung", unit: "%", value: prozent, reason: null, source: "statfs", powerDomain: null });
const speicher = (total: number, used: number): HostMetricPoint[] => [
  { key: "memory:swap_total", group: "memory", device: "host", label: "Swap gesamt", unit: "bytes", value: total, reason: null, source: "proc", powerDomain: null },
  { key: "memory:swap_used", group: "memory", device: "host", label: "Swap belegt", unit: "bytes", value: used, reason: null, source: "proc", powerDomain: null },
];

/** Ein synthetischer Host: `verlauf` sind zwei abgeschlossene Viertelstunden (vor zwei, vor einer Stunde), `ist` der laufende Messwert. */
interface SynthetischerHost {
  label: string;
  verlauf: readonly [readonly HostMetricPoint[], readonly HostMetricPoint[]];
  ist: readonly HostMetricPoint[];
}

/** Vier synthetische Hosts in Soll-Reihenfolge. */
const HOSTS: Record<string, SynthetischerHost> = {
  omarchy: { label: "omarchy", verlauf: [[platte("/", 70), ...speicher(8 * GIB, GIB)], [platte("/", 92), ...speicher(8 * GIB, GIB)]], ist: [platte("/", 92), ...speicher(8 * GIB, GIB)] },
  hivemind: { label: "hivemind", verlauf: [[platte("/", 41), platte("/srv", 60)], [platte("/", 41), platte("/srv", 85)]], ist: [platte("/", 41), platte("/srv", 85)] },
  evox2: { label: "evox2", verlauf: [speicher(100 * GIB, 50 * GIB), speicher(100 * GIB, 84 * GIB)], ist: [platte("/", 96), ...speicher(100 * GIB, 84 * GIB)] },
  nas: { label: "NAS", verlauf: [[platte("/volume1", 30)], [platte("/volume1", 30)]], ist: [platte("/volume1", 30), ...speicher(0, 0)] },
};

const probe = (points: readonly HostMetricPoint[], ts: number) => ({ ts: iso(ts), errors: [], points: [...points] });

/** hostmetrics mit gefälschten Sammlern; der Verlauf steht wie nach zwei Flushes in der Datei. */
async function dienst(): Promise<HostMetricsService> {
  const history = new HostMetricsHistoryStore(":memory:");
  const sources = Object.entries(HOSTS).map(([id, { label, ist }], i) => ({ id, label, kind: i === 0 ? ("hub" as const) : ("ssh" as const), intervalSec: 5, collector: { collect: async () => probe(ist, JETZT) } }));
  const service = createHostMetricsService({ history, nowMs: () => JETZT, logger: { warn: () => undefined }, sources });
  for (const [id, h] of Object.entries(HOSTS)) {
    history.record(id, probe(h.verlauf[0], JETZT - 2 * STD), 0);
    history.record(id, probe(h.verlauf[1], JETZT - STD), 0);
    history.record(id, probe(h.ist, JETZT - 30 * MIN), 0);
  }
  for (const { id } of sources) await service.tick(id);
  return service;
}

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

async function hub(opts: { netz?: NetzFeature }) {
  const dir = await mkdtemp(join(tmpdir(), "netz-routes-"));
  const db = new HubDatabase(":memory:");
  const registry = new AdapterRegistry();
  const tokens = new TokenService(db);
  const sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
  const app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, ...(opts.netz ? { netz: opts.netz } : {}) }));
  cleanup.push(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  return {
    get: (label = "mensch") => app.inject({ method: "GET", url: "/api/netz/state", headers: { authorization: `Bearer ${tokens.issue(label).token}` } }),
    dienste: (label = "mensch") => app.inject({ method: "GET", url: "/api/netz/dienste", headers: { authorization: `Bearer ${tokens.issue(label).token}` } }),
    anonyms: (url = "/api/netz/state", label?: string) => app.inject({ method: "GET", url, ...(label ? { headers: { authorization: `Bearer ${tokens.issue(label).token}` } } : {}) }),
    datenorte: (label = "mensch", suffix = "") => app.inject({ method: "GET", url: `/api/netz/datenorte${suffix}`, headers: { authorization: `Bearer ${tokens.issue(label).token}` } }),
  };
}

/** Ein Netz-Lager mit Sammler für die Routen: die Quellen sind gestellt; die Uhr ist die echte, wie im laufenden Hub. */
async function lager(quellen: readonly NetzQuelle[], soll: NetzSoll = packagedSoll(), restic: NetzResticPort | null = null, datei?: NetzDatenorte) {
  const db = new HubDatabase(":memory:");
  cleanup.push(() => db.close());
  const sammler: NetzAbzugSammler = createNetzAbzugSammler({ store: createSqliteNetzStore(db), quellen, soll, now: Date.now, logger: { warn: () => undefined } });
  cleanup.push(() => sammler.stop());
  return { db, sammler, netz: wireNetz({ hostMetrics: null, db, sammler: { abzug: sammler, restic }, soll, datei }) };
}

/** Eine Quelle über gestellte Antworten: je Abruf der nächste Text, oder wirft die Meldung. */
const quelle = (id: string, antworten: ({ text: string } | { fehler: string })[]): NetzQuelle => {
  let abruf = 0;
  return {
    id,
    label: id,
    art: "ssh",
    intervalSec: 60,
    async abrufen() {
      const antwort = antworten[Math.min(abruf++, antworten.length - 1)]!;
      if ("fehler" in antwort) throw new Error(antwort.fehler);
      return liesAbzug(antwort.text);
    },
  };
};

describe("GET /api/netz/state (EPIC-P110)", () => {
  it("ohne Token 401; ohne Netz-Dienst 501 mit Grund statt 404", async () => {
    const h = await hub({});
    expect((await h.anonyms()).statusCode).toBe(401);
    const res = await h.get();
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ error: "Netz-Cockpit ist nicht eingerichtet" });
  });

  it("liefert den Bericht für vier synthetische Hosts — Ampel, „seit wann“ aus dem Verlauf, unter 4 KB — und Agenten dürfen lesen", async () => {
    const service = await dienst();
    cleanup.push(() => service.stop());
    const h = await hub({ netz: wireNetz({ hostMetrics: service, db: new HubDatabase(":memory:"), sammler: undefined }) });
    const res = await h.get();
    expect(res.statusCode).toBe(200);
    expect(NetzStateReport.parse(res.json())).toEqual({
      generatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      truncated: 0,
      // Kein Sammler in diesem Test: die Abzüge fehlen als Quelle.
      fehlendeQuellen: ["peers", "abzug"],
      hosts: [
        { id: "omarchy", label: "omarchy", error: null, level: "crit", disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5, backups: [], alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "hivemind", label: "hivemind", error: null, level: "warn", disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null, backups: [], alarms: [{ kind: "disk_used", level: "warn", subject: "/srv", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "evox2", label: "evox2", error: null, level: "crit", disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84, backups: [], alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT) }, { kind: "swap_used", level: "crit", subject: "swap", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "nas", label: "NAS", error: null, level: "ok", disks: [{ mount: "/volume1", usedPercent: 30 }], swapUsedPercent: null, backups: [], alarms: [], truncated: 0 },
      ],
    });
    expect(Buffer.byteLength(res.body, "utf8")).toBeLessThanOrEqual(4096);
    expect((await h.get("agent:leser")).statusCode).toBe(200);
  });

  it("ohne Messdienst stehen die Hosts des Solls mit „noch kein Messwert“, und der Bericht nennt die fehlenden Quellen", async () => {
    const db = new HubDatabase(":memory:");
    cleanup.push(() => db.close());
    const h = await hub({ netz: wireNetz({ hostMetrics: null, db, sammler: undefined }) });
    const res = await h.get();
    expect(res.statusCode).toBe(200);
    expect(NetzStateReport.parse(res.json())).toMatchObject({
      truncated: 0,
      fehlendeQuellen: ["messwerte", "abzug"],
      hosts: [
        { id: "omarchy", error: "noch kein Messwert", level: "ok", disks: [], swapUsedPercent: null, backups: [], alarms: [], truncated: 0 },
        { id: "hivemind", error: "noch kein Messwert" },
        { id: "evox2", error: "noch kein Messwert" },
        { id: "nas", error: "noch kein Messwert" },
      ],
    });
  });
});

describe("Backups im Zustandsbericht (EPIC-P110 T110.4)", () => {
  const TAG = 86_400_000;
  const STEMPEL_MS = 1_796_000_000_000;
  const soll: NetzSoll = {
    stand: "2026-12-28",
    hosts: [{ id: "omarchy", label: "omarchy" }],
    backups: [
      { id: "heim-lokal", host: "omarchy", taktSec: 86_400 },
      { id: "heim-vault", host: "omarchy", taktSec: 3_600 },
      { id: "ohne-stempel", host: "omarchy", taktSec: 86_400 },
    ],
    dienste: [],
  };
  const abzugMitStempel = ABZUG.replace("@@ logs/journal", `@@ stempel/heim-lokal\nzeit=${STEMPEL_MS / 1000}\ngroesse=41\nstand-42\n@@ logs/journal`);

  it("Stempel aus dem Abzug: lastOk je Backup, älter als 2 × Takt ist crit — ein Backup ohne Stempel bleibt unbekannt, ohne Alarm", async () => {
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: abzugMitStempel }])], soll);
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    const res = await h.get();
    expect(res.statusCode).toBe(200);
    const report = NetzStateReport.parse(res.json());
    // Die Stempel-Quelle ist gebunden: `stempel` steht nicht mehr unter den fehlenden Quellen, nur der Messdienst.
    expect(report.fehlendeQuellen).toEqual(["messwerte"]);
    expect(report.hosts[0]?.backups).toEqual([
      { id: "heim-lokal", lastOk: iso(STEMPEL_MS) },
      { id: "heim-vault", lastOk: null },
      { id: "ohne-stempel", lastOk: null },
    ]);
    // Der Abzug bringt noch die fehlgeschlagene Unit und das RAID des Fixtures mit; der Backup-Alarm steht zuerst.
    expect(report.hosts[0]?.alarms.map((a) => a.kind)).toEqual(["backup_stale", "service_failed", "raid_degraded"]);
    expect(report.hosts[0]?.alarms[0]).toEqual({ kind: "backup_stale", level: "crit", subject: "heim-lokal", since: iso(STEMPEL_MS + 2 * TAG) });
  });

  it("Restic: der jüngste Snapshot ist der letzte Erfolg; ein Repo, das nicht las, steht als fehlende Quelle im Bericht", async () => {
    const snapshot = "2026-12-27T03:30:00+01:00";
    const restic = createResticPort(
      [
        { id: "heim-vault", host: "omarchy", kommando: [process.execPath, "-e", `process.stdout.write(JSON.stringify([{ time: "${snapshot}", paths: ["/vault"] }]))`], intervalSec: 3600 },
        { id: "kaputt", host: "nas", kommando: [process.execPath, "-e", 'process.stderr.write("restic: repo does not exist"); process.exit(1)'], intervalSec: 3600 },
      ],
      { warn: () => undefined },
    )!;
    cleanup.push(() => restic.stop());
    await restic.abrufen("heim-vault");
    await restic.abrufen("kaputt");
    const { netz } = await lager([], soll, restic);
    const h = await hub({ netz });
    const report = NetzStateReport.parse((await h.get()).json());
    expect(report.fehlendeQuellen).toEqual(["messwerte", "restic"]);
    expect(report.hosts[0]?.backups).toEqual([
      { id: "heim-lokal", lastOk: null },
      { id: "heim-vault", lastOk: new Date(snapshot).toISOString() },
      { id: "ohne-stempel", lastOk: null },
    ]);
    // Stündlicher Takt: crit seit zwei Takte nach dem letzten Snapshot.
    expect(report.hosts[0]?.alarms.filter((a) => a.kind === "backup_stale")).toEqual([{ kind: "backup_stale", level: "crit", subject: "heim-vault", since: iso(Date.parse(snapshot) + 2 * 3_600_000) }]);
  });
});

describe("GET /api/netz/datenorte (EPIC-P110 T110.6, AC-P110-2)", () => {
  const ORT_MS = 1_796_000_000_000;
  const BACKUP_MS = 1_796_000_100_000;
  const datei: NetzDatenorte = {
    stand: "2026-12-28",
    quelle: "20_systems/network/SSOT-Netz.md",
    hosts: [{ id: "omarchy", label: "omarchy", warumd: "30_hosts/omarchy.md" }],
    services: [],
    backups: [{ id: "heim-vault", host: "omarchy", taktSec: 3_600, pfad: "/srv/backups/vault", verifizierung: "Restore-Test" }],
    dataStores: [
      { id: "vault", host: "omarchy", klasse: "heiss", pfad: "/home/user/vault", zugriff: "Obsidian", backup: "heim-vault" },
      { id: "archiv", host: "omarchy", klasse: "kalt", pfad: "/srv/archiv", zugriff: "SMB" },
    ],
  };
  const abzugMitStempeln = ABZUG.replace("@@ logs/journal", `@@ stempel/vault\nzeit=${ORT_MS / 1000}\ngroesse=4096\n@@ stempel/heim-vault\nzeit=${BACKUP_MS / 1000}\ngroesse=41\nstand-7\n@@ logs/journal`);

  it("ohne Token 401; ohne Netz-Dienst 501 mit Grund statt 404", async () => {
    const h = await hub({});
    expect((await h.anonyms("/api/netz/datenorte")).statusCode).toBe(401);
    const res = await h.datenorte();
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ error: "Netz-Cockpit ist nicht eingerichtet" });
  });

  it("ein Agent liest Zustand und Dienste, die Datenorte nicht — Menschenfläche wie der Vault", async () => {
    const { netz } = await lager([]);
    const h = await hub({ netz });
    expect((await h.anonyms("/api/netz/dienste", "agent:leser")).statusCode).toBe(200);
    expect((await h.datenorte("agent:leser")).statusCode).toBe(403);
    expect((await h.datenorte()).statusCode).toBe(200);
  });

  it("Soll × Ist: der Ort mit Größe und Änderung aus dem Stempel, sein Backup mit letztem Erfolg; ohne Stempel unbekannt", async () => {
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: abzugMitStempeln }])], sollAusDatenorte(datei), null, datei);
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    const res = await h.datenorte();
    expect(res.statusCode).toBe(200);
    expect(NetzDatenorteReport.parse(res.json())).toEqual({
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
          ist: { existiert: true, bytes: 4096, geaendertUm: iso(ORT_MS), backup: { id: "heim-vault", pfad: "/srv/backups/vault", taktSec: 3_600, verifizierung: "Restore-Test", lastOk: iso(BACKUP_MS) } },
        },
        { id: "archiv", host: "omarchy", klasse: "kalt", pfad: "/srv/archiv", zugriff: "SMB", geraet: null, warumd: "30_hosts/omarchy.md", ist: { existiert: null, bytes: null, geaendertUm: null, backup: null } },
      ],
    });
  });

  it("?klasse= wählt eine Klasse; eine andere als die drei des Vertrags ist ein Fehler der Anfrage", async () => {
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: abzugMitStempeln }])], sollAusDatenorte(datei), null, datei);
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    const kalt = NetzDatenorteReport.parse((await h.datenorte("mensch", "?klasse=kalt")).json());
    expect(kalt.klasse).toBe("kalt");
    expect(kalt.orte.map((o) => o.id)).toEqual(["archiv"]);
    expect((await h.datenorte("mensch", "?klasse=")).statusCode).toBe(400);
    expect((await h.datenorte("mensch", "?klasse=lauwarm")).json()).toEqual({ error: "klasse muss eine von heiss, warm, kalt sein" });
  });
});

describe("GET /api/netz/dienste (EPIC-P110 T110.3, ADR-0173)", () => {
  it("ohne Token 401; ohne Netz-Dienst 501 mit Grund statt 404", async () => {
    const h = await hub({});
    expect((await h.anonyms("/api/netz/dienste")).statusCode).toBe(401);
    const res = await h.dienste();
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ error: "Netz-Cockpit ist nicht eingerichtet" });
  });

  it("ohne Abzug stehen die vier Hosts des Solls mit „noch kein Abzug“ — die Liste lückt nicht, sie sagt, warum sie fehlt", async () => {
    const { netz } = await lager([]);
    const h = await hub({ netz });
    const res = await h.dienste();
    expect(res.statusCode).toBe(200);
    const report = NetzDiensteReport.parse(res.json());
    expect(report.truncated).toBe(0);
    // Es sammelt jemand — aber die Abzüge der anderen Hubs fehlen.
    expect(report.fehlendeQuellen).toEqual(["peers"]);
    expect(report.hosts.map((x) => [x.id, x.gesammeltUm, x.fehler, x.dienste.length, x.truncated])).toEqual([
      ["omarchy", null, "noch kein Abzug", 0, 0],
      ["hivemind", null, "noch kein Abzug", 0, 0],
      ["evox2", null, "noch kein Abzug", 0, 0],
      ["nas", null, "noch kein Abzug", 0, 0],
    ]);
    // Agenten dürfen lesen: GET ist `read`.
    expect((await h.dienste("agent:leser")).statusCode).toBe(200);
  });

  it("nach einem Durchgang: Dienste mit „seit“, RAM und Soll-Name; ein Host, der nicht antwortet, steht mit seiner Meldung", async () => {
    const { netz, sammler } = await lager([
      quelle("omarchy", [{ text: ABZUG }]),
      quelle("nas", [{ text: ABZUG }, { fehler: "ssh: connect to host nas port 22: Connection refused" }]),
    ]);
    await sammler.tick("omarchy");
    await sammler.tick("nas");
    await sammler.tick("nas");
    const h = await hub({ netz });
    const res = await h.dienste();
    expect(res.statusCode).toBe(200);
    const report = NetzDiensteReport.parse(res.json());
    expect(report.fehlendeQuellen).toEqual(["peers"]);
    expect(report.hosts.map((x) => [x.id, x.fehler])).toEqual([
      ["omarchy", null],
      ["hivemind", "noch kein Abzug"],
      ["evox2", "noch kein Abzug"],
      ["nas", "ssh: connect to host nas port 22: Connection refused"],
    ]);
    // Der letzte gelungene Abzug der NAS bleibt neben der Meldung lesbar, mit seinem Alter.
    expect(report.hosts[3]?.dienste.map((d) => d.id)).toContain("worker-11");
    expect(Date.now() - Date.parse(report.hosts[3]?.gesammeltUm ?? "")).toBeLessThan(5_000);
    expect(report.hosts[0]?.dienste).toEqual([
      { id: "bad.service", art: "unit", name: "Kaputt", status: "failed", seit: "2026-12-28T10:13:53.000Z", ramMb: null, cpuPercent: null, soll: null },
      { id: "kaputt", art: "container", name: "kaputt", status: "failed", seit: "2026-12-10T15:47:52.684Z", ramMb: null, cpuPercent: null, soll: null },
      { id: "läuft", art: "container", name: "läuft", status: "running", seit: "2026-12-02T08:00:00.000Z", ramMb: null, cpuPercent: null, soll: null },
      { id: "web.service", art: "unit", name: "Web   Server", status: "running", seit: "2026-12-22T06:00:43.000Z", ramMb: 1, cpuPercent: null, soll: null },
      { id: "webhook.service", art: "user-unit", name: "Webhook", status: "running", seit: "2026-12-22T06:00:51.000Z", ramMb: 0, cpuPercent: null, soll: null },
      { id: "worker-11", art: "container", name: "worker-11", status: "stopped", seit: "2026-12-10T15:47:52.789Z", ramMb: null, cpuPercent: null, soll: null },
    ]);
  });
});
