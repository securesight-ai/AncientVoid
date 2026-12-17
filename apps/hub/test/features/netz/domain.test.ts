/**
 * EPIC-P110 T110.2/T110.7 (ADR-0154): Schwellen, „seit wann“ und Ruhe — reine Regeln, die Uhr kommt herein.
 */
import { describe, expect, it } from "vitest";
import type { NetzAlarm } from "@ancientvoid/contracts";
import { NETZ_SCHWELLEN, ampel, backupAlarm, schwellenAlarm } from "../../../src/features/netz/domain/alarme.ts";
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
