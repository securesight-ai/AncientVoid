/**
 * EPIC-P110 T110.7 (ADR-0154): Adapter auf die hostmetrics-Punkte — gebundene Verlaufs-Arbeit.
 * Jede Verlaufs-Abfrage kostet (bis zu 90 Tage je Key); der Bericht liest nur, was ein Alarm
 * über der Schwelle braucht, und das ältere Fenster erst, wenn der Lauf am Rand der Woche beginnt.
 */
import { describe, expect, it } from "vitest";
import type { HostMetricRange, HostMetricPoint, HostMetricsHistory } from "@ancientvoid/contracts";
import { createNetzReader } from "../../../src/features/netz/application/state.ts";
import { hostmetricsMesswertPort, type HostMetricsQuelle } from "../../../src/features/netz/infrastructure/hostmetrics-messwert.ts";
import type { NetzAbzugPort } from "../../../src/features/netz/application/ports.ts";

/** Kein Abzug je Host: ohne Einfluss auf die Messwert-Regeln (Ruhe). */
const KEIN_ABZUG: NetzAbzugPort = {
  hosts: () => [],
  host: () => ({ gesammeltUm: null, fehler: "noch kein Abzug", dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] }),
  leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null,
};

const JETZT = Date.parse("2026-12-16T12:00:00.000Z");
const TAG = 86_400_000;
const GIB = 2 ** 30;
const iso = (ms: number): string => new Date(ms).toISOString();

const platte = (mount: string, prozent: number): HostMetricPoint => ({ key: `fs:${mount}:used_percent`, group: "disk", device: mount, label: "Belegung", unit: "%", value: prozent, reason: null, source: "statfs", powerDomain: null });
const speicher = (total: number, used: number): HostMetricPoint[] => [
  { key: "memory:swap_total", group: "memory", device: "host", label: "Swap gesamt", unit: "bytes", value: total, reason: null, source: "proc", powerDomain: null },
  { key: "memory:swap_used", group: "memory", device: "host", label: "Swap belegt", unit: "bytes", value: used, reason: null, source: "proc", powerDomain: null },
];

/** Ein Verlaufspunkt: [Alter in Tagen von jetzt, Wert]. */
type Reihe = readonly (readonly [number, number])[];

/** Eine Quelle mit Zähler: `verlauf` je Bereich und Punkt-Schlüssel, sonst kein Verlauf. */
function quelle(ist: readonly HostMetricPoint[], verlauf: Partial<Record<HostMetricRange, Partial<Record<string, Reihe>>>> = {}) {
  const abfragen: HostMetricRange[] = [];
  const port: HostMetricsQuelle = {
    hosts: () => [{ id: "h", label: "h", status: { ok: true } }],
    detail: () => ({ sample: { ts: iso(JETZT), points: [...ist] } }),
    history: (id, key, range): HostMetricsHistory | null => {
      abfragen.push(range);
      const reihe = verlauf[range]?.[key];
      if (!reihe) return null;
      return { key, range, stepSec: range === "7d" ? 900 : 10_800, points: reihe.map(([tage, wert]) => [JETZT - tage * TAG, wert, wert, wert]), days: [] };
    },
  };
  return { port, abfragen };
}

const bericht = (q: ReturnType<typeof quelle>) =>
  createNetzReader({
    messwert: hostmetricsMesswertPort(q.port),
    stempel: null,
    soll: { stand: "2026-12-16", hosts: [{ id: "h", label: "h" }], backups: [], dienste: [] },
    abzug: KEIN_ABZUG,
    sammelt: true,
    now: () => new Date(JETZT),
  }).report();

describe("hostmetrics-Adapter des Netz-Zustands (EPIC-P110)", () => {
  it("ein gesunder Host liest keinen Verlauf", () => {
    const q = quelle([platte("/", 50), ...speicher(100 * GIB, 10 * GIB)], { "7d": { "fs:/:used_percent": [[1, 50]] } });
    expect(bericht(q).hosts[0]?.level).toBe("ok");
    expect(q.abfragen).toHaveLength(0);
  });

  it("ein Mount über der Schwelle liest die Woche — nicht die 90 Tage, wenn der Lauf in der Woche beginnt", () => {
    const q = quelle([platte("/", 92)], { "7d": { "fs:/:used_percent": [[10, 50], [1, 92]] } });
    expect(bericht(q).hosts[0]?.alarms).toEqual([{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - TAG) }]);
    expect(q.abfragen.length).toBeLessThanOrEqual(1);
  });

  it("beginnt der Lauf am Rand der Woche, entscheidet der 90-Tage-Verlauf — ohne die Punkte, die schon in der Woche liegen", () => {
    const q = quelle([platte("/", 92)], {
      "7d": { "fs:/:used_percent": [[7, 92]] },
      "90d": { "fs:/:used_percent": [[8, 50], [7.2, 92], [6, 92]] },
    });
    expect(bericht(q).hosts[0]?.alarms).toEqual([{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT - 7.2 * TAG) }]);
    expect(q.abfragen.length).toBeLessThanOrEqual(2);
  });

  it("das 90-Tage-Fenster liest je Fensterrand nur einmal: der nächste Bericht innerhalb des Takts gar nicht, danach nur die Woche", () => {
    const q = quelle([platte("/", 92)], { "7d": { "fs:/:used_percent": [[7, 92]] }, "90d": { "fs:/:used_percent": [[8, 50]] } });
    const port = hostmetricsMesswertPort(q.port);
    let ms = JETZT;
    const reader = createNetzReader({ messwert: port, stempel: null, soll: { stand: "2026-12-16", hosts: [{ id: "h", label: "h" }], backups: [], dienste: [] }, abzug: KEIN_ABZUG, sammelt: true, now: () => new Date(ms) });
    expect(reader.report().hosts[0]?.alarms[0]?.since).toBe(iso(JETZT - 7 * TAG));
    expect(reader.report()).toBe(reader.report());
    expect(q.abfragen).toEqual(["7d", "90d"]);
    ms += 30_000;
    reader.report();
    expect(q.abfragen).toEqual(["7d", "90d", "7d"]);
  });

  it("ein Swap über der Schwelle liest belegten und gesamten Swap, je nur die Woche", () => {
    const q = quelle([...speicher(100 * GIB, 84 * GIB)], { "7d": { "memory:swap_used": [[10, 50], [1, 84]], "memory:swap_total": [[10, 100], [1, 100]] } });
    expect(bericht(q).hosts[0]?.alarms).toEqual([{ kind: "swap_used", level: "crit", subject: "swap", since: iso(JETZT - TAG) }]);
    expect(q.abfragen.length).toBeLessThanOrEqual(2);
  });

  it("die Quelle über den Messdienst liefert keine Peers und sagt das; ohne Stempel-Quelle nennt der Bericht auch sie", () => {
    expect(hostmetricsMesswertPort(quelle([]).port).fehlendeQuellen).toEqual(["peers"]);
    expect(bericht(quelle([])).fehlendeQuellen).toEqual(["peers", "stempel"]);
    expect(hostmetricsMesswertPort(null).fehlendeQuellen).toEqual(["messwerte"]);
  });

  it("reicht der Zustand bis über 90 Tage hinaus, gilt der älteste Verlaufspunkt", () => {
    const q = quelle([platte("/", 92)], {
      "7d": { "fs:/:used_percent": [[7, 92], [6, 92]] },
      "90d": { "fs:/:used_percent": [[89.9, 92], [80, 92], [8, 92]] },
    });
    expect(bericht(q).hosts[0]?.alarms[0]?.since).toBe(iso(JETZT - 89.9 * TAG));
    expect(bericht(quelle([platte("/", 92)])).hosts[0]?.alarms).toEqual([{ kind: "disk_used", level: "crit", subject: "/", since: iso(JETZT) }]);
  });
});
