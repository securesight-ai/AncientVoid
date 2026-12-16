/**
 * EPIC-P110 T110.7 (ADR-0154): Read-Model des Netz-Zustands über Ports — vier synthetische Hosts,
 * Soll × Ist, Ruhe und K5 (Bericht höchstens 4 KB).
 */
import { describe, expect, it } from "vitest";
import { NetzStateReport } from "@ancientvoid/contracts";
import type { NetzMesswertPort, NetzSoll, NetzStempelPort } from "../../../src/features/netz/application/ports.ts";
import { NETZ_BERICHT_TAKT_MS, createNetzReader, type NetzReaderDeps } from "../../../src/features/netz/application/state.ts";
import type { Punkt } from "../../../src/features/netz/domain/reihe.ts";

const JETZT = Date.parse("2026-12-16T12:00:00.000Z");
const STD = 3_600_000;
const TAG = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const SOLL: NetzSoll = {
  stand: "2026-12-16",
  hosts: [
    { id: "omarchy", label: "omarchy" },
    { id: "hivemind", label: "hivemind" },
    { id: "evox2", label: "evox2" },
    { id: "nas", label: "NAS" },
  ],
  backups: [
    { id: "nas-nacht", host: "nas", taktSec: 86_400 },
    { id: "heim-lokal", host: "omarchy", taktSec: 86_400 },
    { id: "heim-vault", host: "omarchy", taktSec: 3_600 },
  ],
};

/** Verlauf der Woche je Reihe; vor der Woche liegt nichts. */
const WOCHE: Record<string, Punkt[]> = {
  "omarchy:/": [{ ts: JETZT - 2 * TAG, value: 92 }],
  "hivemind:/srv": [{ ts: JETZT - 5 * 60_000, value: 85 }],
  "evox2:swap": [{ ts: JETZT - TAG, value: 84 }],
};

/** Vier synthetische Hosts: nas wird nicht gemessen, evox2 antwortet nicht mehr. */
const messwert: NetzMesswertPort = {
  hosts: () => [
    { host: "omarchy", label: "omarchy", error: null, ts: JETZT, disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5 },
    { host: "hivemind", label: "hivemind", error: null, ts: JETZT, disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null },
    { host: "evox2", label: "evox2", error: "keine Antwort seit 300 s", ts: JETZT - 300_000, disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84 },
  ],
  belegung: (host, mount, fenster) => (fenster === "woche" ? (WOCHE[`${host}:${mount}`] ?? []) : []),
  swap: (host, fenster) => (fenster === "woche" ? (WOCHE[`${host}:swap`] ?? []) : []),
};

const stempel: NetzStempelPort = {
  lastOk: (_host, backup) => ({ "nas-nacht": JETZT - 3 * TAG, "heim-lokal": JETZT - STD })[backup] ?? null,
};

/** Eine stellbare Uhr: `weiter(ms)` bewegt sie. */
const uhr = (startMs = JETZT) => {
  let ms = startMs;
  return { now: () => new Date(ms), weiter(schritt: number) { ms += schritt; } };
};

const reader = (ports: Partial<Pick<NetzReaderDeps, "messwert" | "stempel">>, now: () => Date = () => new Date(JETZT)) =>
  createNetzReader({ messwert, stempel, soll: SOLL, now, ...ports });

describe("Netz-Zustand (EPIC-P110, ADR-0154)", () => {
  it("bewertet vier synthetische Hosts: Ampel aus den Alarmen, „seit wann“ aus dem Verlauf, Soll × Ist", () => {
    const report = reader({}).report();
    expect(report).toEqual({
      generatedAt: iso(JETZT),
      hosts: [
        {
          id: "omarchy", label: "omarchy", error: null, level: "crit", disks: [{ mount: "/", usedPercent: 92 }], swapUsedPercent: 12.5,
          backups: [{ id: "heim-lokal", lastOk: iso(JETZT - STD) }, { id: "heim-vault", lastOk: null }],
          alarms: [{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - 2 * TAG) }],
        },
        {
          id: "hivemind", label: "hivemind", error: null, level: "warn", disks: [{ mount: "/", usedPercent: 41 }, { mount: "/srv", usedPercent: 85 }], swapUsedPercent: null,
          backups: [], alarms: [{ kind: "disk_used", level: "warn", subject: "/srv", since: iso(JETZT - 5 * 60_000) }],
        },
        {
          id: "evox2", label: "evox2", error: "keine Antwort seit 300 s", level: "crit", disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: 84, backups: [],
          alarms: [
            { kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - 300_000) },
            { kind: "swap_used", level: "crit", subject: "swap", since: iso(JETZT - TAG) },
          ],
        },
        {
          id: "nas", label: "NAS", error: "noch kein Messwert", level: "crit", disks: [], swapUsedPercent: null,
          backups: [{ id: "nas-nacht", lastOk: iso(JETZT - 3 * TAG) }],
          alarms: [{ kind: "backup_stale", level: "crit", subject: "nas-nacht", since: iso(JETZT - TAG) }],
        },
      ],
    });
  });

  it("der Bericht für die vier Hosts bleibt unter 4 KB (K5) und passt zum Vertrag", () => {
    const report = reader({}).report();
    expect(NetzStateReport.parse(report)).toEqual(report);
    expect(Buffer.byteLength(JSON.stringify(report), "utf8")).toBeLessThanOrEqual(4096);
  });

  it("ein gemessener Host außerhalb des Solls steht am Ende; ohne Stempel-Quelle bleibt lastOk unbekannt und ohne Messwert gibt es keinen Alarm", () => {
    const { hosts } = reader({
      messwert: { ...messwert, hosts: () => [{ host: "bastion", label: "Bastion", error: "keine Antwort seit 60 s", ts: null, disks: [], swapUsedPercent: null }] },
      stempel: null,
    }).report();
    expect(hosts.map((h) => h.id)).toEqual(["omarchy", "hivemind", "evox2", "nas", "bastion"]);
    expect(hosts.at(-1)).toMatchObject({ label: "Bastion", error: "keine Antwort seit 60 s", level: "ok", alarms: [] });
    expect(hosts.find((h) => h.id === "nas")).toMatchObject({ level: "ok", backups: [{ id: "nas-nacht", lastOk: null }], alarms: [] });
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
});
