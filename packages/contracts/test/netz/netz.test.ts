import { describe, expect, it } from "vitest";
import { NetzAlarm, NetzStateReport } from "@ancientvoid/contracts";

/** EPIC-P110 T110.7 (ADR-0154): Berichtform des Netz-Zustands. */
const kritisch = { kind: "disk_used", level: "crit", subject: "/", since: "2026-12-10T02:17:00.000Z" } as const;

const host = {
  id: "omarchy",
  label: "omarchy",
  error: null,
  level: "crit",
  disks: [{ mount: "/", usedPercent: 92.3 }],
  swapUsedPercent: null,
  backups: [{ id: "heim-lokal", lastOk: null }],
  alarms: [kritisch],
  truncated: 0,
  warumd: null,
};

const bericht = { generatedAt: "2026-12-16T12:00:00.000Z", hosts: [host], truncated: 0, fehlendeQuellen: [] };

describe("NetzStateReport (EPIC-P110, ADR-0154)", () => {
  it("nimmt einen Bericht nach dem JSON-Roundtrip unverändert wieder auf", () => {
    const wire = JSON.parse(JSON.stringify(bericht));
    expect(NetzStateReport.parse(wire)).toEqual(bericht);
  });

  it("ein Alarm ohne „seit wann“ ist kein Alarm (Ruhe)", () => {
    const { since: _seit, ...ohneSeit } = kritisch;
    expect(NetzAlarm.safeParse(ohneSeit).success).toBe(false);
    expect(NetzStateReport.safeParse({ ...bericht, hosts: [{ ...host, alarms: [ohneSeit] }] }).success).toBe(false);
  });

  it("Ampel, Regel und Stufe sind geschlossene Mengen; eine Belegung außerhalb 0–100 lehnt der Vertrag ab", () => {
    expect(NetzStateReport.safeParse({ ...bericht, hosts: [{ ...host, level: "rot" }] }).success).toBe(false);
    expect(NetzStateReport.safeParse({ ...bericht, hosts: [{ ...host, alarms: [{ ...kritisch, kind: "cpu_hot" }] }] }).success).toBe(false);
    expect(NetzStateReport.safeParse({ ...bericht, hosts: [{ ...host, alarms: [{ ...kritisch, level: "ok" }] }] }).success).toBe(false);
    expect(NetzStateReport.safeParse({ ...bericht, hosts: [{ ...host, disks: [{ mount: "/", usedPercent: 101 }] }] }).success).toBe(false);
  });

  it("mehr als 64 Hosts lehnt der Vertrag ab", () => {
    const viele = Array.from({ length: 65 }, (_, i) => ({ ...host, id: `host-${i}` }));
    expect(NetzStateReport.safeParse({ ...bericht, hosts: viele }).success).toBe(false);
  });

  it("ohne die additiven Felder ist nichts abgeschnitten und fehlt keine Quelle; mit ihnen zählt der Bericht ehrlich", () => {
    const { truncated: _abgeschnitten, fehlendeQuellen: _quellen, ...alt } = bericht;
    const { truncated: _hostAbgeschnitten, warumd: _warumd, ...hostAlt } = host;
    expect(NetzStateReport.parse({ ...alt, hosts: [hostAlt] })).toEqual(bericht);
    // Ein Hub, der den Pfad der „Warum“-Notiz nennt, wird unverändert durchgereicht.
    expect(NetzStateReport.parse({ ...bericht, hosts: [{ ...host, warumd: "30_hosts/omarchy.md" }] }).hosts[0]?.warumd).toBe("30_hosts/omarchy.md");
    expect(NetzStateReport.parse({ ...bericht, truncated: 6, fehlendeQuellen: ["peers", "stempel"], hosts: [{ ...host, truncated: 8 }] })).toMatchObject({
      truncated: 6,
      fehlendeQuellen: ["peers", "stempel"],
      hosts: [{ truncated: 8 }],
    });
    expect(NetzStateReport.safeParse({ ...bericht, truncated: -1 }).success).toBe(false);
  });
});
