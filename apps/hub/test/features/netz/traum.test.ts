/**
 * EPIC-P110 T110.10: der Prüfbericht des Traumzyklus — liest nur, schlägt vor, führt nichts aus.
 */
import { afterEach, describe, expect, it } from "vitest";
import { NetzTraumReport } from "@ancientvoid/contracts";
import { traumBefunde, type TraumHost } from "../../../src/features/netz/domain/traum.ts";
import { fstabMounts, liesAbzug, mounts } from "../../../src/features/netz/infrastructure/abzug.ts";
import { ABZUG, NACHT } from "../../support/netz-abzug.ts";
import { configuredHostId, netzRoutenWerkzeug, quelle } from "../../support/netz-routes.ts";

const { aufraeumen, hub, lager } = netzRoutenWerkzeug();
afterEach(aufraeumen);

const JETZT = Date.UTC(2026, 11, 28, 4, 0);
const GIB = 1024 ** 3;
const leer: TraumHost = { host: "h", alarme: [], dienste: [], nacht: null, ohneKopie: [] };
const nacht = { ts: JETZT, tmp: [], bak: [], logs: [], journalBytes: null, fstab: [], mounts: [], fehlkonfig: [], meldungen: [] };

describe("traumBefunde (T110.10)", () => {
  it("eine langsam lesende Datei bekommt das Refresh-Kommando, sicher als ein Argument", () => {
    const alarm = { kind: "read_slow", level: "warn", subject: "/m/a'; rm -rf x", since: "2026-12-27T04:00:00.000Z" } as const;
    expect(traumBefunde({ ...leer, alarme: [alarm] }, JETZT)).toEqual([
      expect.objectContaining({ reihe: "ssd", stufe: "warn", vorschlag: `scripts/dream/ssd-refresh.sh '/m/a'\\''; rm -rf x'` }),
    ]);
    // Gekürzter Pfad: kein Kommando.
    expect(traumBefunde({ ...leer, alarme: [{ ...alarm, subject: "…/a" }] }, JETZT)[0]?.vorschlag).toBeNull();
  });

  it("Journal über 1 GB und alte Dateien stehen als info; genau 1 GB meldet nichts", () => {
    expect(traumBefunde({ ...leer, nacht: { ...nacht, journalBytes: GIB } }, JETZT)).toEqual([]);
    const befunde = traumBefunde({ ...leer, nacht: { ...nacht, journalBytes: GIB + 1, tmp: [{ pfad: "/tmp/agent-1", bytes: 1, zeitMs: 0 }] } }, JETZT);
    expect(befunde.map((b) => [b.reihe, b.stufe, b.vorschlag])).toEqual([
      ["logs", "info", "journalctl --vacuum-size=1G"],
      ["tote_dateien", "info", null],
    ]);
  });
});

describe("Drift und Fehlkonfiguration (T110.16, T110.17)", () => {
  it("ein fstab-Ziel ohne Mount und eine Unit ins Leere stehen im Bericht; ohne gelesene Mounts folgt nichts", () => {
    const mit = { ...nacht, fstab: ["/", "/daten"], mounts: ["/"], fehlkonfig: [{ art: "unit", name: "a.service", fehlt: "/opt/a" }] as const };
    expect(traumBefunde({ ...leer, nacht: mit }, JETZT).map((b) => [b.reihe, b.gegenstand])).toEqual([
      ["drift", "/daten"],
      ["fehlkonfig", "a.service → /opt/a"],
    ]);
    expect(traumBefunde({ ...leer, nacht: { ...mit, mounts: [], fehlkonfig: [] } }, JETZT)).toEqual([]);
  });

  it("liest fstab ohne Swap und noauto, mit maskierten Leerzeichen", () => {
    const abzug = liesAbzug(
      "@@ netz-probe\nversion=1\nmodus=nacht\n@@ dateisystem/fstab\nUUID=1 / btrfs rw 0 0\nUUID=2 none swap sw 0 0\n//nas/x /mnt/nas cifs noauto,rw 0 0\n/dev/sdb1 /mnt/mit\\040Platz ext4 rw 0 0\n@@ dateisystem/mounts\n/ /dev/x btrfs\n/mnt/mit\\x20Platz /dev/sdb1 ext4",
    );
    expect(fstabMounts(abzug)).toEqual(["/", "/mnt/mit Platz"]);
    expect(mounts(abzug)).toEqual(["/", "/mnt/mit Platz"]);
  });
});

describe("GET /api/netz/traum", () => {
  it("der Tageslauf speist den Bericht; ohne ihn steht der Host unter ohneNachtlauf; Agenten lesen ihn nicht", async () => {
    const ich = configuredHostId();
    const eigene = quelle(ich, [{ text: ABZUG }, { text: NACHT }]);
    // Der Bericht zeigt Hosts aus dem Soll: der eigene muss darin stehen, auch wo er nicht „omarchy“ heißt.
    const soll = { stand: "2026-12-28", hosts: [{ id: ich, label: ich }], backups: [], dienste: [] };
    const { netz, sammler } = await lager([{ ...eigene, art: "hub" }], soll);
    await sammler.tick(ich);
    const h = await hub({ netz });
    const vorher = NetzTraumReport.parse((await h.anonyms("/api/netz/traum", "mensch")).json());
    expect(vorher.ohneNachtlauf).toContain(ich);
    await sammler.nachtTick(ich);
    await sammler.nachtTick(ich);
    const bericht = NetzTraumReport.parse((await h.anonyms("/api/netz/traum", "mensch")).json());
    expect(bericht.ohneNachtlauf).not.toContain(ich);
    expect(bericht.befunde.some((b) => b.host === ich && (b.reihe === "tote_dateien" || b.reihe === "logs"))).toBe(true);
    expect((await h.anonyms("/api/netz/traum")).statusCode).toBe(401);
    expect((await h.anonyms("/api/netz/traum", "agent:leser")).statusCode).toBe(403);
  });
});
