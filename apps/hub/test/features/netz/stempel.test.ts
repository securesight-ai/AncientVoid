/**
 * EPIC-P110 T110.4 (ADR-0154, ADR-0173): Stempel-Port der Backups — der Stempel auf dem Host geht vor, Restic
 * meldet den Rest, und was keiner von beiden kennt, bleibt unbekannt statt beruhigend.
 */
import { describe, expect, it } from "vitest";
import { createNetzStempelPort } from "../../../src/features/netz/application/stempel.ts";
import type { NetzAbzugPort, NetzHostSicht, NetzResticPort } from "../../../src/features/netz/application/ports.ts";
import type { StempelZeile } from "../../../src/features/netz/domain/abzug.ts";

const T0 = Date.UTC(2026, 11, 27, 3, 30);

const sicht = (stempel: readonly StempelZeile[]): NetzHostSicht => ({ gesammeltUm: null, fehler: null, dienste: [], sockets: [], raid: [], stempel, meldungen: [] });
const LEER: NetzHostSicht = { ...sicht([]), fehler: "noch kein Abzug" };
const abzug = (stempel: readonly StempelZeile[]): NetzAbzugPort => ({ hosts: () => ["h"], host: (id) => (id === "h" ? sicht(stempel) : LEER), leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null });
const stempel = (kennung: string, zeitMs: number | null): StempelZeile => ({ kennung, zeitMs, bytes: 41, inhalt: "stand-42", fehler: zeitMs === null ? "Datei nicht vorhanden: /x" : null });
const restic = (lastOk: Record<string, number>, fehlendeQuellen: string[] = []): NetzResticPort => ({
  start: async () => undefined,
  stop: () => undefined,
  abrufen: async () => undefined,
  fehlendeQuellen,
  lastOk: (host, backup) => (host === "h" ? (lastOk[backup] ?? null) : null),
});

describe("Stempel-Port der Backups (EPIC-P110 T110.4)", () => {
  it("der Stempel auf dem Host geht vor; ohne ihn kommt Restic; ohne beides bleibt der letzte Erfolg unbekannt", () => {
    const port = createNetzStempelPort({ abzug: abzug([stempel("lokal", T0), stempel("weg", null)]), restic: restic({ lokal: T0 - 1, vault: T0 - 2, "weg": T0 - 3 }) });
    expect(port.lastOk("h", "lokal")).toBe(T0);
    expect(port.lastOk("h", "vault")).toBe(T0 - 2);
    // Ein Stempel, der nicht lesbar war, meldet nichts — Restic darf.
    expect(port.lastOk("h", "weg")).toBe(T0 - 3);
    expect(port.lastOk("h", "unbekannt")).toBeNull();
    expect(port.lastOk("anderer", "lokal")).toBeNull();
    expect(port.fehlendeQuellen).toEqual([]);
  });

  it("ohne Restic-Quelle und ohne Stempel: unbekannt, und keine Quelle wird als fehlend genannt", () => {
    const port = createNetzStempelPort({ abzug: abzug([]), restic: null });
    expect(port.lastOk("h", "lokal")).toBeNull();
    expect(port.fehlendeQuellen).toEqual([]);
  });

  it("was Restic nicht lesen kann, steht in den fehlenden Quellen des Ports", () => {
    expect(createNetzStempelPort({ abzug: abzug([]), restic: restic({}, ["restic"]) }).fehlendeQuellen).toEqual(["restic"]);
  });
});
