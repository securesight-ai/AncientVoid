/**
 * EPIC-P110 T110.15 (AC-P110-6): die Inventur-Funde vom 01.12. zurückgerechnet. Mit dem Stand von damals
 * meldet der Prüflauf die leeren tgz-Snapshots, den seit dem 02.09. stehenden rsync-Snapshot, die volle
 * Wurzel und den Datenort ohne zweite Kopie.
 */
import { describe, expect, it } from "vitest";
import { NetzDatenorte } from "@ancientvoid/contracts";
import { createNetzReader } from "../../../src/features/netz/application/state.ts";
import { createNetzTraumReader } from "../../../src/features/netz/application/traum.ts";
import type { NetzAbzugPort, NetzSoll } from "../../../src/features/netz/application/ports.ts";

const DAMALS = new Date("2026-12-01T04:00:00Z");
const TAG = 86_400_000;

const datei = NetzDatenorte.parse({
  stand: "2026-12-01",
  quelle: "Inventur",
  hosts: [{ id: "omarchy", label: "omarchy" }],
  services: [],
  backups: [{ id: "rsync-23", host: "omarchy", taktSec: 86_400, pfad: "/mnt/snapshots", verifizierung: "" }],
  dataStores: [{ id: "securesight", host: "omarchy", klasse: "heiss", pfad: "/srv/securesight.ai", zugriff: "lokal" }],
});
const soll: NetzSoll = { stand: datei.stand, hosts: datei.hosts, backups: datei.backups, dienste: [] };
const abzug: NetzAbzugPort = {
  hosts: () => ["omarchy"],
  host: () => ({ gesammeltUm: DAMALS.toISOString(), fehler: null, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] }),
  sollFehltSeit: () => null,
  leseBefunde: () => [],
  nacht: () => ({
    ts: DAMALS.getTime(),
    tmp: [],
    bak: [{ pfad: "/mnt/snapshots/brain-2026-11-30.tgz", bytes: 128, zeitMs: DAMALS.getTime() - TAG }],
    logs: [],
    journalBytes: null,
    fstab: [],
    mounts: [],
    fehlkonfig: [],
    meldungen: [],
  }),
};

describe("Historien-Test (AC-P110-6)", () => {
  it("meldet alle vier Funde der Inventur", () => {
    const state = createNetzReader({
      messwert: {
        fehlendeQuellen: [],
        hosts: () => [{ host: "omarchy", label: "omarchy", error: null, ts: DAMALS.getTime(), disks: [{ mount: "/", usedPercent: 96 }], swapUsedPercent: null }],
        belegung: () => [{ ts: DAMALS.getTime() - TAG, value: 96 }],
        swap: () => [],
      },
      stempel: { fehlendeQuellen: [], lastOk: () => Date.parse("2026-09-02T02:00:00Z") },
      soll,
      abzug,
      sammelt: true,
      now: () => DAMALS,
    });
    const befunde = createNetzTraumReader({ state, abzug, datei, now: () => DAMALS }).report().befunde;
    expect(befunde.map((b) => [b.reihe, b.stufe, b.gegenstand])).toEqual([
      ["disk", "crit", "/"],
      ["backups", "crit", "rsync-23"],
      ["backups", "warn", "/srv/securesight.ai"],
      ["tote_dateien", "info", "/mnt/snapshots/brain-2026-11-30.tgz"],
    ]);
  });
});
