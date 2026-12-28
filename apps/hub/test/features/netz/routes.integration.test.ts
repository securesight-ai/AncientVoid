/**
 * EPIC-P110 T110.7 (ADR-0154): GET /api/netz/state über die echte Composition — vier synthetische Hosts
 * aus hostmetrics (Sammler gefälscht, Verlauf im Speicher), Soll aus der Datei im Paket, K5.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import { NetzStateReport, type HostMetricPoint } from "@ancientvoid/contracts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireNetz } from "../../../src/composition/netz.ts";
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
    anonyms: () => app.inject({ method: "GET", url: "/api/netz/state" }),
  };
}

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
    const h = await hub({ netz: wireNetz({ hostMetrics: service }) });
    const res = await h.get();
    expect(res.statusCode).toBe(200);
    expect(NetzStateReport.parse(res.json())).toEqual({
      generatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      truncated: 0,
      fehlendeQuellen: ["peers", "stempel"],
      hosts: [
        { id: "omarchy", label: "omarchy", error: null, level: "crit", disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5, backups: [], dienste: [], ssdDateien: [], alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "hivemind", label: "hivemind", error: null, level: "warn", disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null, backups: [], dienste: [], ssdDateien: [], alarms: [{ kind: "disk_used", level: "warn", subject: "/srv", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "evox2", label: "evox2", error: null, level: "crit", disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84, backups: [], dienste: [], ssdDateien: [], alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT) }, { kind: "swap_used", level: "crit", subject: "swap", since: iso(JETZT - STD) }], truncated: 0 },
        { id: "nas", label: "NAS", error: null, level: "ok", disks: [{ mount: "/volume1", usedPercent: 30 }], swapUsedPercent: null, backups: [], dienste: [], ssdDateien: [], alarms: [], truncated: 0 },
      ],
    });
    expect(Buffer.byteLength(res.body, "utf8")).toBeLessThanOrEqual(4096);
    expect((await h.get("agent:leser")).statusCode).toBe(200);
  });

  it("ohne Messdienst stehen die Hosts des Solls mit „noch kein Messwert“, und der Bericht nennt die fehlenden Quellen", async () => {
    const h = await hub({ netz: wireNetz({ hostMetrics: null }) });
    const res = await h.get();
    expect(res.statusCode).toBe(200);
    expect(NetzStateReport.parse(res.json())).toMatchObject({
      truncated: 0,
      fehlendeQuellen: ["messwerte", "stempel"],
      hosts: [
        { id: "omarchy", error: "noch kein Messwert", level: "ok", disks: [], swapUsedPercent: null, backups: [], alarms: [], truncated: 0 },
        { id: "hivemind", error: "noch kein Messwert" },
        { id: "evox2", error: "noch kein Messwert" },
        { id: "nas", error: "noch kein Messwert" },
      ],
    });
  });
});
