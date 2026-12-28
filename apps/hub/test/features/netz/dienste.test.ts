/**
 * EPIC-P110 T110.3 (ADR-0173): die Dienste-Liste je Host — Reihenfolge, Zuordnung zum Soll, Grenzen und
 * die ehrliche Lücke: ein Host ohne Abzug steht mit der Meldung, woher sie kommt.
 */
import { describe, expect, it } from "vitest";
import { NETZ_GRENZEN, NetzDiensteReport } from "@ancientvoid/contracts";
import { createNetzDiensteReader } from "../../../src/features/netz/application/dienste.ts";
import type { NetzAbzugPort, NetzHostSicht, NetzSoll } from "../../../src/features/netz/application/ports.ts";
import { NOCH_KEIN_ABZUG } from "../../../src/features/netz/application/sicht.ts";
import type { NetzDienstStand } from "../../../src/features/netz/domain/abzug.ts";

const T0 = Date.UTC(2026, 11, 28, 12);
const iso = (ms: number): string => new Date(ms).toISOString();

const SOLL: NetzSoll = {
  stand: "2026-12-28",
  hosts: [
    { id: "omarchy", label: "omarchy" },
    { id: "nas", label: "NAS" },
  ],
  backups: [],
  dienste: [
    { host: "omarchy", name: "Web", beschreibung: "", pruefung: { unit: "web.service" } },
    { host: "omarchy", name: "Bus", beschreibung: "", pruefung: { userUnit: "bus.service" } },
    { host: "nas", name: "Wachhund", beschreibung: "", pruefung: { container: "wachhund" } },
  ],
};

const dienst = (id: string, art: NetzDienstStand["art"], status: NetzDienstStand["status"], name = id): NetzDienstStand => ({
  id,
  art,
  name,
  status,
  seitMs: T0,
  ramBytes: null,
  cpuPercent: null,
  exitCode: null,
  beendetMs: null,
});

const LEER: NetzHostSicht = { gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] };
const aktuell = (dienste: readonly NetzDienstStand[]): NetzHostSicht => ({ ...LEER, gesammeltUm: iso(T0), fehler: null, dienste });

const port = (sichten: Record<string, NetzHostSicht>): NetzAbzugPort => ({ hosts: () => Object.keys(sichten), host: (id) => sichten[id] ?? LEER, leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null });
const bericht = (sichten: Record<string, NetzHostSicht>, sammelt = true, soll = SOLL) => createNetzDiensteReader({ abzug: port(sichten), soll, sammelt }).report();

describe("Dienste-Liste (EPIC-P110 T110.3, ADR-0173)", () => {
  it("die Hosts stehen in der Reihenfolge des Solls, was nur gesammelt wird folgt sortiert; jeder Dienst nennt seinen Soll-Namen", () => {
    const report = bericht({
      omarchy: {
        ...aktuell([
          dienst("web.service", "unit", "running", "Web   Server"),
          { ...dienst("bus.service", "user-unit", "running"), ramBytes: 3 * 2 ** 20 + 2 ** 19, cpuPercent: 1.4 },
          dienst("tot.service", "unit", "failed"),
          dienst("alt", "container", "stopped"),
          dienst("webhook.service", "unit", "running", "Webhook"),
        ]),
        // Alle Arrays stehen in der Liste, nicht nur die ohne Redundanz; die Bewertung bleibt beim Zustandsbericht.
        raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: T0 - 86_400_000 }],
      },
      bastion: { ...LEER, fehler: "Permission denied (publickey)" },
    });
    expect(NetzDiensteReport.parse(report)).toEqual(report);
    expect(report).toEqual({
      truncated: 0,
      fehlendeQuellen: ["peers"],
      hosts: [
        {
          id: "omarchy",
          label: "omarchy",
          gesammeltUm: iso(T0),
          fehler: null,
          truncated: 0,
          dienste: [
            // Fehlgeschlagen vor laufend vor stillstehend, innerhalb nach Name.
            { id: "tot.service", art: "unit", name: "tot.service", status: "failed", seit: iso(T0), ramMb: null, cpuPercent: null, soll: null },
            { id: "bus.service", art: "user-unit", name: "bus.service", status: "running", seit: iso(T0), ramMb: 4, cpuPercent: 1, soll: "Bus" },
            { id: "web.service", art: "unit", name: "Web   Server", status: "running", seit: iso(T0), ramMb: null, cpuPercent: null, soll: "Web" },
            { id: "webhook.service", art: "unit", name: "Webhook", status: "running", seit: iso(T0), ramMb: null, cpuPercent: null, soll: null },
            { id: "alt", art: "container", name: "alt", status: "stopped", seit: iso(T0), ramMb: null, cpuPercent: null, soll: null },
          ],
          raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, seit: iso(T0 - 86_400_000) }],
        },
        { id: "nas", label: "NAS", gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], raid: [], truncated: 0 },
        { id: "bastion", label: "bastion", gesammeltUm: null, fehler: "Permission denied (publickey)", dienste: [], raid: [], truncated: 0 },
      ],
    });
  });

  it("ein nicht aktueller Abzug zeigt weiter seine Dienste — neben der Meldung, die sagt, wie alt er ist", () => {
    const [omarchy] = bericht({ omarchy: { ...aktuell([dienst("web.service", "unit", "running")]), fehler: "keine Antwort seit 400 s" } }).hosts;
    expect(omarchy).toMatchObject({ gesammeltUm: iso(T0), fehler: "keine Antwort seit 400 s", dienste: [{ id: "web.service", status: "running", soll: "Web" }] });
  });

  it("die Grenze je Host schneidet nicht still: 205 Dienste → 200 in der Liste und 5 gezählt; 70 Hosts → 64", () => {
    const viele = Array.from({ length: NETZ_GRENZEN.dienste + 5 }, (_, i) => dienst(`d${String(i).padStart(4, "0")}.service`, "unit", "running"));
    const { hosts } = bericht({ omarchy: aktuell(viele) });
    expect(hosts[0]?.dienste).toHaveLength(NETZ_GRENZEN.dienste);
    expect(hosts[0]?.truncated).toBe(5);
    expect(NetzDiensteReport.parse(bericht({ omarchy: aktuell(viele) }))).toBeDefined();
    const soll: NetzSoll = { ...SOLL, hosts: Array.from({ length: 70 }, (_, i) => ({ id: `host-${i}`, label: `Host ${i}` })) };
    const report = bericht({}, true, soll);
    expect(report.hosts).toHaveLength(NETZ_GRENZEN.hosts);
    expect(report.truncated).toBe(70 - NETZ_GRENZEN.hosts);
  });

  it("ohne Sammler steht `abzug` unter den fehlenden Quellen; hat jeder Host des Solls einen Abzug, fehlt kein Peer", () => {
    expect(bericht({ omarchy: aktuell([]), nas: aktuell([]) }, false).fehlendeQuellen).toEqual(["abzug"]);
    expect(bericht({ omarchy: aktuell([]), nas: aktuell([]) }).fehlendeQuellen).toEqual([]);
    // Ein Host, von dem nur die Meldung eines scheiternden Abzugs kommt, wird abgerufen — es fehlt kein Peer.
    expect(bericht({ omarchy: aktuell([]), nas: { ...LEER, fehler: "Permission denied (publickey)" } }).fehlendeQuellen).toEqual([]);
  });
});
