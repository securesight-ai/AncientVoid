/**
 * EPIC-P110 T110.7 (ADR-0154): Read-Model des Netz-Zustands über Ports — vier synthetische Hosts,
 * Soll × Ist, Ruhe und K5 (Bericht höchstens 4 KB).
 */
import { describe, expect, it } from "vitest";
import { NetzStateReport } from "@ancientvoid/contracts";
import type { NetzAbzugPort, NetzMesswertPort, NetzSoll, NetzStempelPort } from "../../../src/features/netz/application/ports.ts";
import type { NetzHostSicht } from "../../../src/features/netz/application/ports.ts";
import { NOCH_KEIN_ABZUG } from "../../../src/features/netz/application/sicht.ts";
import { NETZ_BERICHT_TAKT_MS, createNetzReader, type NetzReaderDeps } from "../../../src/features/netz/application/state.ts";
import type { Punkt } from "../../../src/features/netz/domain/reihe.ts";

const JETZT = Date.parse("2026-12-16T12:00:00.000Z");
const MIN = 60_000;
const STD = 3_600_000;
const TAG = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const SOLL: NetzSoll = {
  stand: "2026-12-16",
  hosts: [
    { id: "omarchy", label: "omarchy" },
    { id: "hivemind", label: "hivemind" },
    { id: "evox2", label: "evox2" },
    { id: "nas", label: "NAS", warumd: "30_hosts/nas.md" },
  ],
  backups: [
    { id: "nas-nacht", host: "nas", taktSec: 86_400 },
    { id: "heim-lokal", host: "omarchy", taktSec: 86_400 },
    { id: "heim-vault", host: "omarchy", taktSec: 3_600 },
  ],
  dienste: [],
};

/** Ein Abzug-Port ohne jeden Abzug: jeder Host „noch kein Abzug“, ohne Alarm (Ruhe). */
const KEIN_ABZUG: NetzAbzugPort = {
  hosts: () => [],
  host: () => ({ gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] }),
  leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null,
};

const AKTUELL: NetzHostSicht = { gesammeltUm: iso(JETZT - MIN), fehler: null, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] };

/** Ein Abzug-Port mit je Host einer Sicht und den Anfängen der Soll-Abweichungen je Soll-Dienst. */
const abzugUeber = (sichten: Record<string, NetzHostSicht>, fehltSeit: Record<string, number> = {}): NetzAbzugPort => ({
  hosts: () => Object.keys(sichten),
  host: (id) => sichten[id] ?? KEIN_ABZUG.host(id),
  leseBefunde: () => [], nacht: () => null, sollFehltSeit: (_host, dienst) => fehltSeit[dienst] ?? null,
});

/** Verlauf der Woche je Reihe; vor der Woche liegt nichts. */
const WOCHE: Record<string, Punkt[]> = {
  "omarchy:/": [{ ts: JETZT - 2 * TAG, value: 92 }],
  "hivemind:/srv": [{ ts: JETZT - 5 * 60_000, value: 85 }],
  "evox2:swap": [{ ts: JETZT - TAG, value: 84 }],
};

/** Vier synthetische Hosts: nas wird nicht gemessen, evox2 antwortet nicht mehr. */
const messwert: NetzMesswertPort = {
  fehlendeQuellen: [],
  hosts: () => [
    { host: "omarchy", label: "omarchy", error: null, ts: JETZT, disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5 },
    { host: "hivemind", label: "hivemind", error: null, ts: JETZT, disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null },
    { host: "evox2", label: "evox2", error: "keine Antwort seit 300 s", ts: JETZT - 300_000, disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84 },
  ],
  belegung: (host, mount, fenster) => (fenster === "woche" ? (WOCHE[`${host}:${mount}`] ?? []) : []),
  swap: (host, fenster) => (fenster === "woche" ? (WOCHE[`${host}:swap`] ?? []) : []),
};

const stempel: NetzStempelPort = {
  fehlendeQuellen: [],
  lastOk: (_host, backup) => ({ "nas-nacht": JETZT - 3 * TAG, "heim-lokal": JETZT - STD })[backup] ?? null,
};

/** Eine stellbare Uhr: `weiter(ms)` bewegt sie. */
const uhr = (startMs = JETZT) => {
  let ms = startMs;
  return { now: () => new Date(ms), weiter(schritt: number) { ms += schritt; } };
};

const reader = (ports: Partial<Pick<NetzReaderDeps, "messwert" | "stempel" | "soll" | "abzug" | "sammelt">> = {}, now: () => Date = () => new Date(JETZT)) =>
  createNetzReader({ messwert, stempel, soll: SOLL, abzug: KEIN_ABZUG, sammelt: true, now, ...ports });

describe("Netz-Zustand (EPIC-P110, ADR-0154)", () => {
  it("bewertet vier synthetische Hosts: Ampel aus den Alarmen, „seit wann“ aus dem Verlauf, Soll × Ist", () => {
    const report = reader({}).report();
    expect(report).toEqual({
      generatedAt: iso(JETZT),
      truncated: 0,
      fehlendeQuellen: [],
      hosts: [
        {
          id: "omarchy", label: "omarchy", warumd: null, error: null, level: "crit", disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5,
          backups: [{ id: "heim-lokal", lastOk: iso(JETZT - STD) }, { id: "heim-vault", lastOk: null }],
          alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - 2 * TAG) }], truncated: 0,
        },
        {
          id: "hivemind", label: "hivemind", warumd: null, error: null, level: "warn", disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null,
          backups: [], alarms: [{ kind: "disk_used", level: "warn", subject: "/srv", since: iso(JETZT - 5 * 60_000) }], truncated: 0,
        },
        {
          id: "evox2", label: "evox2", warumd: null, error: "keine Antwort seit 300 s", level: "crit", disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84, backups: [],
          alarms: [
            { kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - 300_000) },
            { kind: "swap_used", level: "crit", subject: "swap", since: iso(JETZT - TAG) },
          ], truncated: 0,
        },
        {
          id: "nas", label: "NAS", warumd: "30_hosts/nas.md", error: "noch kein Messwert", level: "crit", disks: [], swapUsedPercent: null,
          backups: [{ id: "nas-nacht", lastOk: iso(JETZT - 3 * TAG) }],
          alarms: [{ kind: "backup_stale", level: "crit", subject: "nas-nacht", since: iso(JETZT - TAG) }], truncated: 0,
        },
      ],
    });
  });

  it("der Bericht für die vier Hosts bleibt unter 4 KB (K5) und passt zum Vertrag", () => {
    const report = reader({}).report();
    expect(NetzStateReport.parse(report)).toEqual(report);
    expect(Buffer.byteLength(JSON.stringify(report), "utf8")).toBeLessThanOrEqual(4096);
  });

  it("ein gemessener Host außerhalb des Solls steht am Ende; ohne Stempel-Quelle bleibt lastOk unbekannt, ohne Alarm, und der Bericht nennt die Quelle", () => {
    const { hosts, fehlendeQuellen } = reader({
      // 97 %, aber ohne Zeitstempel: kein Alarm (Ruhe).
      messwert: { ...messwert, hosts: () => [{ host: "bastion", label: "Bastion", error: "keine Antwort seit 60 s", ts: null, disks: [{ mount: "/", usedPercent: 97 }], swapUsedPercent: null }] },
      stempel: null,
    }).report();
    expect(hosts.map((h) => h.id)).toEqual(["omarchy", "hivemind", "evox2", "nas", "bastion"]);
    expect(hosts.at(-1)).toMatchObject({ label: "Bastion", error: "keine Antwort seit 60 s", level: "ok", alarms: [] });
    expect(hosts.find((h) => h.id === "nas")).toMatchObject({ level: "ok", backups: [{ id: "nas-nacht", lastOk: null }], alarms: [] });
    expect(fehlendeQuellen).toEqual(["stempel"]);
  });

  it("was der Messwert-Port nicht lesen kann, steht im Bericht", () => {
    expect(reader({ messwert: { ...messwert, fehlendeQuellen: ["peers"] } }).report().fehlendeQuellen).toEqual(["peers"]);
  });

  it("ohne laufenden Sammler steht `abzug` unter den fehlenden Quellen", () => {
    expect(reader({ sammelt: false }).report().fehlendeQuellen).toEqual(["abzug"]);
    expect(reader({ sammelt: false, stempel: null }).report().fehlendeQuellen).toEqual(["stempel", "abzug"]);
  });

  it("aus dem Abzug (ADR-0173): fehlgeschlagene Unit, RAID ohne Redundanz und fehlender Soll-Dienst sind crit mit „seit“", () => {
    const dienst = (id: string, art: "unit" | "container", status: "failed" | "running", seitMs: number) => ({ id, art, name: id, status, seitMs, ramBytes: null, cpuPercent: null, exitCode: null, beendetMs: null });
    const abzug = abzugUeber(
      {
        omarchy: { ...AKTUELL, dienste: [dienst("wache.service", "unit", "failed", JETZT - 5 * MIN), dienst("web.service", "unit", "running", JETZT - TAG), dienst("alt", "container", "failed", JETZT - MIN)] },
        evox2: AKTUELL,
        nas: { ...AKTUELL, raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: JETZT - 3 * TAG }] },
        hivemind: { ...AKTUELL, fehler: "keine Antwort seit 400 s", dienste: [dienst("tot.service", "unit", "failed", JETZT - 10 * MIN)] },
      },
      { "agent-bus": JETZT - 2 * STD },
    );
    const { hosts } = reader({
      abzug,
      soll: { ...SOLL, dienste: ["evox2", "hivemind"].map((host) => ({ host, name: "agent-bus", beschreibung: "", pruefung: { port: 18799 } })) },
    }).report();
    // Ein Container mit Fehlerende steht still — er stört nicht, er alarmiert nicht.
    expect(hosts[0]?.alarms.at(-1)).toEqual({ kind: "service_failed", level: "crit", subject: "wache.service", since: iso(JETZT - 5 * MIN) });
    expect(hosts.find((h) => h.id === "evox2")?.alarms.at(-1)).toEqual({ kind: "service_drift", level: "crit", subject: "agent-bus", since: iso(JETZT - 2 * STD) });
    expect(hosts.find((h) => h.id === "nas")?.alarms.at(-1)).toEqual({ kind: "raid_degraded", level: "crit", subject: "md2", since: iso(JETZT - 3 * TAG) });
    expect(hosts.find((h) => h.id === "nas")?.level).toBe("crit");
  });

  it("ist der Abzug eines Hosts nicht aktuell, kommt aus ihm kein Alarm (Ruhe) — auch keine Soll-Abweichung", () => {
    const { hosts } = reader({
      abzug: abzugUeber({ nas: { ...AKTUELL, fehler: "keine Antwort seit 400 s", raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: JETZT - 3 * TAG }] } }, { "nas-dienst": JETZT }),
    }).report();
    expect(hosts.find((h) => h.id === "nas")?.alarms.map((a) => a.kind)).toEqual(["backup_stale"]);
  });

  it("innerhalb des Takts gilt der berechnete Bericht; danach wird neu ausgewertet", () => {
    const zeit = uhr();
    let abfragen = 0;
    const r = reader({ messwert: { ...messwert, hosts: () => (abfragen += 1, messwert.hosts()) } }, zeit.now);
    const zuerst = r.report();
    zeit.weiter(NETZ_BERICHT_TAKT_MS - 1);
    expect(r.report()).toBe(zuerst);
    expect(r.report().generatedAt).toBe(iso(JETZT));
    zeit.weiter(1);
    expect(r.report()).not.toBe(zuerst);
    expect(r.report().generatedAt).toBe(iso(JETZT + NETZ_BERICHT_TAKT_MS));
    expect(abfragen).toBe(2);
  });

  it("geht der Uhrstand zurück, wird neu ausgewertet — ein Zeitsprung friert den Bericht nicht ein", () => {
    const zeit = uhr();
    let abfragen = 0;
    const r = reader({ messwert: { ...messwert, hosts: () => (abfragen += 1, messwert.hosts()) } }, zeit.now);
    const zuerst = r.report();
    zeit.weiter(-10 * 60_000);
    expect(r.report()).not.toBe(zuerst);
    expect(abfragen).toBe(2);
  });

  it("Grenzen schneiden nicht still: 70 Hosts → 64 im Bericht und 6 gezählt", () => {
    const { hosts, truncated } = createNetzReader({
      messwert: { ...messwert, hosts: () => [] },
      stempel: null,
      soll: { stand: "2026-12-16", hosts: Array.from({ length: 70 }, (_, i) => ({ id: `host-${i}`, label: `Host ${i}` })), backups: [], dienste: [] },
      abzug: KEIN_ABZUG,
      sammelt: true,
      now: () => new Date(JETZT),
    }).report();
    expect(hosts).toHaveLength(64);
    expect(hosts.at(-1)?.id).toBe("host-63");
    expect(truncated).toBe(6);
  });

  it("Grenzen je Host: Platten, Backups und Alarme werden gezählt, die Ampel kennt auch die abgeschnittenen Alarme", () => {
    const viele = Array.from({ length: 40 }, (_, i) => i);
    const { hosts } = createNetzReader({
      messwert: {
        ...messwert,
        hosts: () => [{ host: "omarchy", label: "omarchy", error: null, ts: JETZT, disks: viele.map((i) => ({ mount: `/d${i}`, usedPercent: i % 2 ? 92 : 85 })), swapUsedPercent: null }],
        belegung: () => [],
      },
      stempel: { fehlendeQuellen: [], lastOk: () => JETZT - 3 * TAG },
      soll: { stand: "2026-12-16", hosts: [{ id: "omarchy", label: "omarchy" }], backups: viele.map((i) => ({ id: `b${i}`, host: "omarchy", taktSec: 86_400 })), dienste: [] },
      abzug: KEIN_ABZUG,
      sammelt: true,
      now: () => new Date(JETZT),
    }).report();
    // 8 Platten, 8 Backups und 16 Alarme fehlen: 40 + 40 Einträge, 40 + 40 Alarme.
    expect(hosts[0]).toMatchObject({ level: "crit", truncated: 32 });
    expect(hosts[0]?.disks).toHaveLength(32);
    expect(hosts[0]?.backups).toHaveLength(32);
    expect(hosts[0]?.alarms).toHaveLength(64);
  });
});
