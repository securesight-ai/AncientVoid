/**
 * EPIC-P110 T110.4: Restic lesen — der jüngste Snapshot aus der Antwort von `restic snapshots --json`, gelesen
 * über ein festes Kommando ohne Shell. Als Kommando dient die Node des Testprozesses: bestimmt, ohne Attrappe
 * im Pfad, und sie zeigt, dass ein Argument mit Leerzeichen und Sonderzeichen unverändert ankommt.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createResticPort, juengsterSnapshot } from "../../../src/features/netz/infrastructure/restic.ts";
import type { NetzResticPort } from "../../../src/features/netz/application/ports.ts";

const T26 = Date.parse("2026-12-26T03:30:00.123+01:00");
const T27 = Date.parse("2026-12-27T03:30:00.000+01:00");

/** Die Form von `restic snapshots --json`: Nanosekunden, Zeitzone, dazu Baum, Pfade und Kennungen. */
const SNAPSHOTS = JSON.stringify([
  { time: "2026-12-26T03:30:00.123456789+01:00", parent: "b", tree: "t", paths: ["/home", "/srv"], hostname: "h", username: "root", id: "c", short_id: "c" },
  { time: "2026-12-27T03:30:00.000000001+01:00", parent: "c", tree: "t", paths: ["/home"], hostname: "h", username: "root", id: "d", short_id: "d" },
]);

/** Ein Kommando, das `text` ausgibt — die Node des Testprozesses, ohne Shell dazwischen. */
const schreibe = (text: string): string[] => [process.execPath, "-e", `process.stdout.write(${JSON.stringify(text)})`];

const offen: NetzResticPort[] = [];
afterEach(() => {
  for (const port of offen.splice(0)) port.stop();
});
const port = (quellen: Parameters<typeof createResticPort>[0], warnungen: string[] = []): NetzResticPort => {
  const erzeugt = createResticPort(quellen, { warn: (message, fields) => warnungen.push(`${message} ${JSON.stringify(fields)}`) })!;
  offen.push(erzeugt);
  return erzeugt;
};

describe("jüngster Snapshot (EPIC-P110 T110.4)", () => {
  it("liest die Zeit mit Nanosekunden und Zone; die jüngste gewinnt, egal in welcher Reihenfolge", () => {
    expect(juengsterSnapshot(SNAPSHOTS)).toBe(T27);
    expect(juengsterSnapshot(JSON.stringify([{ time: new Date(T26).toISOString() }, { time: new Date(T27).toISOString() }, { time: "2026-11-01T00:00:00Z" }]))).toBe(T27);
  });

  it("ein leeres Repo hat keinen Snapshot — das ist gelesen, nicht gescheitert", () => {
    expect(juengsterSnapshot("[]")).toBeNull();
  });

  it("was keine Snapshot-Liste ist, wirft mit lesbarem Grund", () => {
    expect(() => juengsterSnapshot("Willkommen")).toThrow("keine Snapshot-Liste");
    expect(() => juengsterSnapshot("[{}]")).toThrow("keine Snapshot-Liste");
    expect(() => juengsterSnapshot(JSON.stringify({ time: "2026-12-27T03:30:00Z" }))).toThrow("keine Snapshot-Liste");
  });
});

describe("Restic-Port (EPIC-P110 T110.4)", () => {
  it("liest je Quelle über das feste Kommando; vor dem ersten Lesen steht die Quelle als fehlend", async () => {
    const p = port([{ id: "vault", host: "omarchy", kommando: schreibe(SNAPSHOTS), intervalSec: 3600 }]);
    expect(p.lastOk("omarchy", "vault")).toBeNull();
    expect(p.fehlendeQuellen).toEqual(["restic"]);
    await p.abrufen("vault");
    expect(p.lastOk("omarchy", "vault")).toBe(T27);
    expect(p.lastOk("nas", "vault")).toBeNull();
    expect(p.lastOk("omarchy", "anders")).toBeNull();
    expect(p.fehlendeQuellen).toEqual([]);
  });

  it("ein Kommando, das scheitert: eine Meldung je Fehlerfolge, die Quelle als fehlend, kein letzter Erfolg", async () => {
    const warnungen: string[] = [];
    const p = port([{ id: "kaputt", host: "nas", kommando: [process.execPath, "-e", 'process.stderr.write("restic: unable to open repo"); process.exit(1)'], intervalSec: 3600 }], warnungen);
    await p.abrufen("kaputt");
    await p.abrufen("kaputt");
    expect(p.lastOk("nas", "kaputt")).toBeNull();
    expect(p.fehlendeQuellen).toEqual(["restic"]);
    expect(warnungen).toEqual(['netz restic source failed {"id":"kaputt","error":"restic: unable to open repo"}']);
  });

  it("ein leeres Repo ist gelesen: kein letzter Erfolg, aber auch keine fehlende Quelle", async () => {
    const p = port([{ id: "leer", host: "nas", kommando: schreibe("[]"), intervalSec: 3600 }]);
    await p.abrufen("leer");
    expect(p.lastOk("nas", "leer")).toBeNull();
    expect(p.fehlendeQuellen).toEqual([]);
  });

  it("start liest sofort und endet, wenn die erste Lesung steht; ohne Quellen gibt es keinen Port", async () => {
    expect(createResticPort([], { warn: () => undefined })).toBeNull();
    const p = port([{ id: "vault", host: "omarchy", kommando: schreibe(SNAPSHOTS), intervalSec: 3600 }]);
    await p.start();
    p.stop();
    expect(p.lastOk("omarchy", "vault")).toBe(T27);
  });
});
