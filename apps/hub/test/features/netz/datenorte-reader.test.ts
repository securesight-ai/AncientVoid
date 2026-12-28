/**
 * EPIC-P110 T110.6 (AC-P110-2): Datenorte — Soll × Ist. Der Ist-Zustand kommt aus dem Stempel unter der Kennung
 * des Orts auf seinem Host; was dort fehlt, ist unbekannt, nicht gesund.
 */
import { describe, expect, it } from "vitest";
import { NETZ_KLASSEN, NetzDatenorteReport, type NetzDatenorte } from "@ancientvoid/contracts";
import { createNetzDatenorteReader } from "../../../src/features/netz/application/datenorte.ts";
import type { NetzAbzugPort, NetzHostSicht, NetzStempelPort } from "../../../src/features/netz/application/ports.ts";
import { NOCH_KEIN_ABZUG } from "../../../src/features/netz/application/sicht.ts";
import type { StempelZeile } from "../../../src/features/netz/domain/abzug.ts";

const T0 = Date.UTC(2026, 11, 20, 12);
const iso = (ms: number): string => new Date(ms).toISOString();

const DATEI: NetzDatenorte = {
  stand: "2026-12-28",
  quelle: "20_systems/network/SSOT-Netz.md",
  hosts: [
    { id: "omarchy", label: "omarchy", warumd: "30_hosts/omarchy.md" },
    { id: "nas", label: "NAS" },
    { id: "bastion", label: "Bastion" },
  ],
  services: [],
  backups: [{ id: "nas-nacht", host: "nas", taktSec: 86_400, pfad: "/volume1/backups", verifizierung: "Restore-Test" }],
  dataStores: [
    { id: "vault", host: "omarchy", klasse: "heiss", pfad: "/home/user/vault", zugriff: "Obsidian", backup: "nas-nacht", geraet: "nvme0n1" },
    { id: "modelle", host: "omarchy", klasse: "warm", pfad: "/mnt/modelle", zugriff: "llama.cpp" },
    { id: "archiv", host: "nas", klasse: "kalt", pfad: "/volume1/archiv", zugriff: "SMB" },
  ],
};

const stempel = (kennung: string, ein: Partial<StempelZeile> = {}): StempelZeile => ({ kennung, zeitMs: T0, bytes: 4096, inhalt: null, fehler: null, ...ein });
const sicht = (stempel: readonly StempelZeile[]): NetzHostSicht => ({ gesammeltUm: iso(T0), fehler: null, dienste: [], sockets: [], raid: [], stempel, meldungen: [] });
const KEIN_ABZUG: NetzHostSicht = { ...sicht([]), gesammeltUm: null, fehler: NOCH_KEIN_ABZUG };
const abzugUeber = (sichten: Record<string, NetzHostSicht>): NetzAbzugPort => ({ hosts: () => Object.keys(sichten), host: (id) => sichten[id] ?? KEIN_ABZUG, leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null });
const stempelPort = (lastOk: Record<string, number>): NetzStempelPort => ({ fehlendeQuellen: [], lastOk: (host, backup) => (lastOk[`${host}/${backup}`] ?? null) });

const bericht = (klasse: "heiss" | "warm" | "kalt" | null = null, sichten: Record<string, NetzHostSicht> = {}, sammelt = true, lastOk: Record<string, number> = { "nas/nas-nacht": T0 - 3_600_000 }) =>
  createNetzDatenorteReader({ datei: DATEI, abzug: abzugUeber(sichten), stempel: stempelPort(lastOk), sammelt }).report(klasse);

describe("Datenorte: Soll × Ist (EPIC-P110 T110.6)", () => {
  it("ohne Klasse alle Orte in der Reihenfolge der Datei; eine Klasse wählt ihre — und nennt die Wahl", () => {
    expect(bericht().orte.map((o) => o.id)).toEqual(["vault", "modelle", "archiv"]);
    const kalt = bericht("kalt");
    expect(NetzDatenorteReport.parse(kalt)).toEqual(kalt);
    expect(kalt.klasse).toBe("kalt");
    expect(kalt.orte.map((o) => [o.host, o.pfad, o.zugriff, o.warumd])).toEqual([["nas", "/volume1/archiv", "SMB", null]]);
    expect(bericht(null)).toMatchObject({ stand: "2026-12-28", quelle: "20_systems/network/SSOT-Netz.md", klasse: null });
  });

  it("der Stempel unter der Kennung des Orts ist sein Ist: vorhanden mit Größe und Änderung, fehlend oder unbekannt", () => {
    const [vault, modelle, archiv] = bericht(null, {
      omarchy: sicht([stempel("vault"), stempel("modelle", { fehler: "Datei nicht vorhanden: /mnt/modelle" })]),
      nas: sicht([stempel("archiv", { fehler: "Permission denied" })]),
    }).orte;
    expect(vault).toMatchObject({ geraet: "nvme0n1", warumd: "30_hosts/omarchy.md", ist: { existiert: true, bytes: 4096, geaendertUm: iso(T0) } });
    expect(modelle?.ist).toMatchObject({ existiert: false, bytes: null, geaendertUm: null });
    // Nicht lesbar ist nicht „fehlt“: unbekannt.
    expect(archiv?.ist).toMatchObject({ existiert: null, bytes: null, geaendertUm: null });
    expect(bericht(null, {}).orte.map((o) => o.ist.existiert)).toEqual([null, null, null]);
  });

  it("das Backup des Orts nennt Pfad, Takt, Prüfung und seinen letzten Erfolg; ohne Backup bleibt das Feld leer", () => {
    const [vault, modelle] = bericht().orte;
    expect(vault?.ist.backup).toEqual({ id: "nas-nacht", pfad: "/volume1/backups", taktSec: 86_400, verifizierung: "Restore-Test", lastOk: iso(T0 - 3_600_000) });
    expect(modelle?.ist.backup).toBeNull();
    // Ohne Stempel des Backups: letzter Erfolg unbekannt, nicht „heute“.
    expect(bericht(null, {}, true, {}).orte[0]?.ist.backup).toMatchObject({ id: "nas-nacht", lastOk: null });
  });

  it("fehlende Quellen: ohne Sammler `abzug`; `peers`, solange ein Host des Solls gar keinen Abzug hat", () => {
    expect(bericht(null, {}, false).fehlendeQuellen).toEqual(["abzug", "peers"]);
    expect(bericht(null, { omarchy: sicht([]), nas: sicht([]), bastion: sicht([]) }).fehlendeQuellen).toEqual([]);
  });

  it("die drei Klassen des Vertrags", () => {
    expect(NETZ_KLASSEN.map((k) => bericht(k).orte.length)).toEqual([1, 1, 1]);
  });
});
