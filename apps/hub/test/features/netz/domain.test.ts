/**
 * EPIC-P110 T110.2/T110.7 (ADR-0154): Schwellen, „seit wann“ und Ruhe — reine Regeln, die Uhr kommt herein.
 */
import { describe, expect, it } from "vitest";
import type { NetzAlarm } from "@ancientvoid/contracts";
import { NETZ_SCHWELLEN, ampel, backupAlarm, dienstAlarme, raidAlarme, schwellenAlarm, sollAlarm } from "../../../src/features/netz/domain/alarme.ts";
import type { Abzug, NetzDienstStand } from "../../../src/features/netz/domain/abzug.ts";
import { containerStatus, dienststaende, sollIst, sollName, unitStatus } from "../../../src/features/netz/domain/dienste.ts";
import type { Punkt } from "../../../src/features/netz/domain/reihe.ts";

const T0 = Date.parse("2026-12-16T10:00:00.000Z");
const MIN = 60_000;
const TAG = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const p = (minuten: number, value: number): Punkt => ({ ts: T0 + minuten * MIN, value });
const TAG_IN_MIN = 1440;

describe("Mount-Belegung (ADR-0154: ab 80 % warn, ab 90 % crit)", () => {
  const verlauf = (): Punkt[] => [p(0, 70), p(5, 85), p(10, 92)];

  it("85 % sind warn und gelten seit dem ersten Punkt über 80 % im Verlauf", () => {
    expect(schwellenAlarm("disk_used", "/", p(15, 85), [verlauf()], NETZ_SCHWELLEN.platte)).toEqual({
      kind: "disk_used",
      level: "warn",
      subject: "/",
      since: iso(T0 + 5 * MIN),
    });
  });

  it("92 % sind crit und gelten seit dem ersten Punkt über 90 % im Verlauf", () => {
    expect(schwellenAlarm("disk_used", "/", p(15, 92), [verlauf()], NETZ_SCHWELLEN.platte)).toEqual({
      kind: "disk_used",
      level: "crit",
      subject: "/",
      since: iso(T0 + 10 * MIN),
    });
  });

  it("ohne Verlauf beginnt der Zustand mit dem laufenden Messwert; ein Unterschreiten beendet den Lauf", () => {
    expect(schwellenAlarm("disk_used", "/", p(15, 92), [], NETZ_SCHWELLEN.platte)).toEqual({
      kind: "disk_used",
      level: "crit",
      subject: "/",
      since: iso(T0 + 15 * MIN),
    });
    expect(schwellenAlarm("disk_used", "/", p(15, 85), [[p(0, 85), p(5, 79.9)]], NETZ_SCHWELLEN.platte)).toEqual({
      kind: "disk_used",
      level: "warn",
      subject: "/",
      since: iso(T0 + 15 * MIN),
    });
  });

  it("die Schwelle ist eingeschlossen: 79,9 % ohne Alarm, 80 % warn, 90 % crit", () => {
    expect(schwellenAlarm("disk_used", "/", p(0, 79.9), [], NETZ_SCHWELLEN.platte)).toBeNull();
    expect(schwellenAlarm("disk_used", "/", p(0, 80), [], NETZ_SCHWELLEN.platte)?.level).toBe("warn");
    expect(schwellenAlarm("disk_used", "/", p(0, 90), [], NETZ_SCHWELLEN.platte)?.level).toBe("crit");
  });

  it("ohne laufenden Messwert keinen Alarm, auch wenn der Verlauf darüber liegt", () => {
    expect(schwellenAlarm("disk_used", "/", null, [[p(0, 95)]], NETZ_SCHWELLEN.platte)).toBeNull();
  });
});

describe("„seit wann“ in Fenstern (ADR-0154): gebundene Arbeit", () => {
  const kritisch = (since: string): NetzAlarm => ({ kind: "disk_used", level: "crit", subject: "/", since });

  it("beginnt der Lauf in der Woche, bleibt das ältere Fenster ungelesen", () => {
    let gelesen = 0;
    const fenster = function* (): Generator<readonly Punkt[]> {
      gelesen += 1;
      yield [p(0, 70), p(5, 92)];
      gelesen += 1;
      yield [p(-3 * TAG_IN_MIN, 92)];
    };
    expect(schwellenAlarm("disk_used", "/", p(15, 92), fenster(), NETZ_SCHWELLEN.platte)).toEqual(kritisch(iso(T0 + 5 * MIN)));
    expect(gelesen).toBe(1);
  });

  it("liegt die Woche ganz über der Schwelle, entscheidet das ältere Fenster", () => {
    const woche: Punkt[] = [p(0, 92), p(5, 92)];
    expect(schwellenAlarm("disk_used", "/", p(15, 92), [woche, [p(-3 * TAG_IN_MIN, 50), p(-2 * TAG_IN_MIN, 92), p(-TAG_IN_MIN, 92)]], NETZ_SCHWELLEN.platte)).toEqual(
      kritisch(iso(T0 - 2 * TAG)),
    );
    // Endet das ältere Fenster unter der Schwelle, beginnt der Lauf am Rand der Woche.
    expect(schwellenAlarm("disk_used", "/", p(15, 92), [woche, [p(-2 * TAG_IN_MIN, 92), p(-TAG_IN_MIN, 50)]], NETZ_SCHWELLEN.platte)).toEqual(kritisch(iso(T0)));
  });

  it("reicht der Zustand über alle Fenster hinaus, gilt der älteste Punkt", () => {
    expect(schwellenAlarm("disk_used", "/", p(15, 92), [[p(0, 92)], [p(-90 * TAG_IN_MIN, 92), p(-TAG_IN_MIN, 92)]], NETZ_SCHWELLEN.platte)).toEqual(
      kritisch(iso(T0 - 90 * TAG)),
    );
  });
});

describe("Swap (ADR-0154: ab 80 % crit)", () => {
  it("84 % sind crit seit dem ersten Punkt über 80 % im Verlauf; 79 % sind kein Alarm", () => {
    expect(schwellenAlarm("swap_used", "swap", p(15, 84), [[p(0, 40), p(10, 81)]], NETZ_SCHWELLEN.swap)).toEqual({
      kind: "swap_used",
      level: "crit",
      subject: "swap",
      since: iso(T0 + 10 * MIN),
    });
    expect(schwellenAlarm("swap_used", "swap", p(15, 79.9), [[p(0, 81)]], NETZ_SCHWELLEN.swap)).toBeNull();
  });
});

describe("Backup (ADR-0154: crit, wenn der letzte Erfolg älter als das Zweifache des Takts ist)", () => {
  it("ein Stempel älter als 2 × Takt ist crit — seit letzter Erfolg + 2 × Takt", () => {
    const zuletzt = T0 - 2 * TAG - 1;
    expect(backupAlarm("nas-nacht", zuletzt, TAG, T0)).toEqual({ kind: "backup_stale", level: "crit", subject: "nas-nacht", since: iso(T0 - 1) });
  });

  it("der Takt zählt: stündlich gilt als veraltet nach 2 h und 1 s", () => {
    expect(backupAlarm("vault-skript", T0 - 2 * 3_600_000 - 1000, 3_600_000, T0)).toEqual({
      kind: "backup_stale",
      level: "crit",
      subject: "vault-skript",
      since: iso(T0 - 1000),
    });
  });

  it("genau 2 × Takt ist noch kein Alarm; ohne Stempel keinen (Ruhe)", () => {
    expect(backupAlarm("nas-nacht", T0 - 2 * TAG, TAG, T0)).toBeNull();
    expect(backupAlarm("nas-nacht", T0 - 3 * TAG, TAG, T0 - 2 * TAG)).toBeNull();
    expect(backupAlarm("nas-nacht", null, TAG, T0)).toBeNull();
  });
});

describe("Dienste aus dem Abzug (ADR-0173)", () => {
  const dienst = (id: string, art: NetzDienstStand["art"], status: NetzDienstStand["status"]): NetzDienstStand => ({ id, art, name: id, status, seitMs: null, ramBytes: null, cpuPercent: null, exitCode: null, beendetMs: null });
  const laeuft = (id: string, art: NetzDienstStand["art"] = "unit"): NetzDienstStand => dienst(id, art, "running");
  const socket = { protokoll: "tcp" as const, adresse: "0.0.0.0", port: 18799, welt: true, prozess: null, pid: null };
  const abzug = (meldungen: Record<string, string[]> = {}): Abzug => ({
    version: 1,
    modus: "abzug",
    jetztMs: null,
    uptimeSec: null,
    abschnitte: new Map(Object.entries(meldungen).map(([name, meldungen]) => [name, { zeilen: [], meldungen }])),
  });

  it("Zustand einer Unit und eines Containers: was mit einem Fehler endet oder sich so neu startet, ist fehlgeschlagen", () => {
    expect(["active", "activating", "reloading", "deactivating", "failed", "inactive"].map(unitStatus)).toEqual(["running", "running", "running", "running", "failed", "unknown"]);
    expect(containerStatus("running", 0)).toBe("running");
    expect(containerStatus("restarting", 0)).toBe("running");
    expect(containerStatus("restarting", 1)).toBe("failed");
    expect(containerStatus("exited", 0)).toBe("stopped");
    expect(containerStatus("exited", 3)).toBe("failed");
    expect(containerStatus("created", null)).toBe("stopped");
  });

  it("„seit“: eine laufende Unit seit ihrem Start, eine fehlgeschlagene seit ihrem Ende; ohne Zeit des Hosts der Abzug", () => {
    const units = [
      { art: "unit" as const, unit: "a.service", active: "active", beschreibung: "A", aktivSeitMs: 100, inaktivSeitMs: 50, ramBytes: null, cpuNs: null },
      { art: "unit" as const, unit: "b.service", active: "failed", beschreibung: "B", aktivSeitMs: 300, inaktivSeitMs: 400, ramBytes: null, cpuNs: null },
      { art: "unit" as const, unit: "c.service", active: "activating", beschreibung: "C", aktivSeitMs: null, inaktivSeitMs: 900, ramBytes: null, cpuNs: null },
    ];
    expect(dienststaende(units, [], 1000).map((d) => [d.id, d.status, d.seitMs])).toEqual([
      ["a.service", "running", 100],
      ["b.service", "failed", 400],
      ["c.service", "running", 1000],
    ]);
    // Ein laufender Container seit seinem letzten Start, nicht seit seiner Erstellung.
    const behaelter = [{ id: "1", name: "w", zustand: "running", erstelltMs: 10, gestartetMs: 20, beendetMs: null, exitCode: 0 }];
    expect(dienststaende([], behaelter, 1000)).toEqual([{ id: "w", art: "container", name: "w", status: "running", seitMs: 20, ramBytes: null, cpuPercent: null, exitCode: 0, beendetMs: null }]);
  });

  it("Soll/Ist: läuft eine Angabe, läuft der Dienst; sonst fehlt er — außer, eine Quelle der Prüfung war stumm", () => {
    const dienste = [laeuft("web.service"), laeuft("bus.service", "user-unit"), laeuft("wachhund", "container")];
    expect(sollIst({ unit: "web.service" }, dienste, [], abzug())).toBe("laeuft");
    expect(sollIst({ unit: "web.service", port: 18799 }, dienste, [socket], abzug())).toBe("laeuft");
    expect(sollIst({ port: 18799 }, dienste, [socket], abzug())).toBe("laeuft");
    expect(sollIst({ userUnit: "bus.service" }, dienste, [], abzug())).toBe("laeuft");
    expect(sollIst({ container: "wachhund" }, dienste, [], abzug())).toBe("laeuft");
    // Die Unit ist eine andere: ein „bus.service“ des Benutzers ist nicht das des Systems.
    expect(sollIst({ unit: "bus.service" }, dienste, [], abzug())).toBe("fehlt");
    expect(sollIst({ unit: "web.socket", port: 22 }, dienste, [socket], abzug())).toBe("fehlt");
    expect(sollIst({ container: "fehlt" }, dienste, [], abzug())).toBe("fehlt");
    // Stumm: aus einer ungelesenen Quelle folgt kein Fehlen — auch nicht über die Unit neben dem Port.
    expect(sollIst({ unit: "web.socket" }, dienste, [], abzug({ "dienste/unit": ["kein systemd"] }))).toBe("unbekannt");
    expect(sollIst({ port: 22 }, dienste, [], abzug({ ports: ["ss: socket failed"] }))).toBe("unbekannt");
    expect(sollIst({ container: "fehlt" }, [], [], abzug({ "dienste/container": ["Cannot connect to the Docker daemon"] }))).toBe("unbekannt");
    expect(sollIst({ unit: "web.socket", port: 22 }, dienste, [], abzug({ ports: ["ss: socket failed"] }))).toBe("unbekannt");
    // „kein Docker“ heißt: dort kann der Container nicht laufen.
    expect(sollIst({ container: "fehlt" }, [], [], abzug({ "dienste/container": ["kein Docker"] }))).toBe("fehlt");
    // Läuft aber eine andere Angabe, läuft der Dienst — egal ob eine Quelle stumm war.
    expect(sollIst({ unit: "web.service", port: 22 }, dienste, [], abzug({ ports: ["ss: socket failed"] }))).toBe("laeuft");
  });

  it("Zuordnung zum Soll über Unit, Benutzer-Unit oder Container", () => {
    const soll = [
      { name: "Web", pruefung: { unit: "web.service" } },
      { name: "Bus", pruefung: { userUnit: "bus.service" } },
      { name: "Wachhund", pruefung: { container: "wachhund" } },
      { name: "Nur Port", pruefung: { port: 18799 } },
    ];
    expect(sollName(soll, laeuft("web.service"))).toBe("Web");
    expect(sollName(soll, laeuft("bus.service", "user-unit"))).toBe("Bus");
    expect(sollName(soll, laeuft("wachhund", "container"))).toBe("Wachhund");
    expect(sollName(soll, laeuft("bus.service"))).toBeNull();
    expect(sollName(soll, laeuft("web.service", "user-unit"))).toBeNull();
    expect(sollName(soll, laeuft("anders.service"))).toBeNull();
    expect(sollName([], laeuft("web.service"))).toBeNull();
  });

  it("Alarme aus dem Abzug: fehlgeschlagene Units crit, Container mit Fehlerende nicht; Soll-Abweichung und RAID crit mit „seit“", () => {
    const seit = dienstAlarme([dienst("tot.service", "unit", "failed"), dienst("kaputt", "container", "failed"), dienst("web.service", "unit", "running")]);
    expect(seit).toEqual([]);
    expect(dienstAlarme([{ ...dienst("tot.service", "unit", "failed"), seitMs: T0 - MIN }, { ...dienst("bus.service", "user-unit", "failed"), seitMs: T0 - 2 * MIN }])).toEqual([
      { kind: "service_failed", level: "crit", subject: "tot.service", since: iso(T0 - MIN) },
      { kind: "service_failed", level: "crit", subject: "bus.service", since: iso(T0 - 2 * MIN) },
    ]);
    expect(sollAlarm("Web", T0 - MIN)).toEqual({ kind: "service_drift", level: "crit", subject: "Web", since: iso(T0 - MIN) });
    // Ohne Zeitanker kein Alarm (Ruhe).
    expect(sollAlarm("Web", null)).toBeNull();
    expect(raidAlarme([{ name: "md2", seitMs: T0 - TAG }, { name: "md127", seitMs: null }])).toEqual([{ kind: "raid_degraded", level: "crit", subject: "md2", since: iso(T0 - TAG) }]);
  });
});

describe("Ampel", () => {
  const warn: NetzAlarm = { kind: "disk_used", level: "warn", subject: "/srv", since: iso(T0) };
  const crit: NetzAlarm = { kind: "backup_stale", level: "crit", subject: "nas-nacht", since: iso(T0) };

  it("zeigt die höchste Alarmstufe; ohne Alarm ok", () => {
    expect(ampel([])).toBe("ok");
    expect(ampel([warn])).toBe("warn");
    expect(ampel([warn, crit])).toBe("crit");
    expect(ampel([crit, warn])).toBe("crit");
  });
});
