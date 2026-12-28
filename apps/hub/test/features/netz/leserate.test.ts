/**
 * EPIC-P110 T110.21/T110.22 (AC-P110-9): Read Disturb — gemessen wird die Lesegeschwindigkeit; langsam ist,
 * was dauerhaft mehr als 30 % unter der eigenen früheren Messung oder unter den Nachbarn liegt.
 */
import { afterEach, describe, expect, it } from "vitest";
import { NetzStateReport } from "@ancientvoid/contracts";
import { leseBefunde, NETZ_LESE, type LeseMessung } from "../../../src/features/netz/domain/leserate.ts";
import { ABZUG, LESERATE } from "../../support/netz-abzug.ts";
import { configuredHostId, netzRoutenWerkzeug, quelle } from "../../support/netz-routes.ts";

const { aufraeumen, hub, lager } = netzRoutenWerkzeug();
afterEach(aufraeumen);

const TAG = 86_400_000;
const T0 = Date.UTC(2026, 11, 28, 4, 0);

const m = (pfad: string, tag: number, bytesProSek: number, mehr: Partial<LeseMessung> = {}): LeseMessung => ({ pfad, ts: T0 + tag * TAG, mtimeMs: 1, bytes: 100, mount: "/", bytesProSek, ...mehr });

describe("leseBefunde (AC-P110-9)", () => {
  it("meldet eine Datei, die zweimal hintereinander mehr als 30 % langsamer liest, seit der ersten langsamen Messung", () => {
    const reihe = [m("a", 0, 5800), m("a", 1, 2300), m("a", 2, 2400)];
    expect(leseBefunde(reihe, T0 + 2 * TAG)).toEqual([{ pfad: "a", seitMs: T0 + TAG }]);
  });

  it("eine einzelne langsame Messung, eine Erholung und 30 % auf den Punkt melden nichts", () => {
    expect(leseBefunde([m("a", 0, 5800), m("a", 1, 2300)], T0 + TAG)).toEqual([]);
    expect(leseBefunde([m("a", 0, 5800), m("a", 1, 2300), m("a", 2, 5700)], T0 + 2 * TAG)).toEqual([]);
    expect(leseBefunde([m("a", 0, 1000), m("a", 1, 700), m("a", 2, 700)], T0 + 2 * TAG)).toEqual([]);
  });

  it("neu geschrieben beginnt der Verlauf neu: die alte Bestmarke zählt nicht mehr", () => {
    const reihe = [m("a", 0, 5800), m("a", 1, 2300, { mtimeMs: 2 }), m("a", 2, 2300, { mtimeMs: 2 })];
    expect(leseBefunde(reihe, T0 + 2 * TAG)).toEqual([]);
  });

  it("eine schon beim ersten Messen langsame Datei fällt an ihrer Nachbarin auf demselben Einhängepunkt auf", () => {
    const reihe = [m("alt", 0, 2300), m("neu", 0, 5800), m("alt", 1, 2300), m("neu", 1, 5800)];
    expect(leseBefunde(reihe, T0 + TAG)).toEqual([{ pfad: "alt", seitMs: T0 }]);
    // Eine andere Platte ist kein Vergleich.
    expect(leseBefunde(reihe.map((x) => (x.pfad === "neu" ? { ...x, mount: "/mnt" } : x)), T0 + TAG)).toEqual([]);
  });

  it("ohne aktuelle Messung gilt nichts mehr", () => {
    const reihe = [m("a", 0, 5800), m("a", 1, 2300), m("a", 2, 2300)];
    expect(leseBefunde(reihe, T0 + 2 * TAG + NETZ_LESE.gueltigMs + 1)).toEqual([]);
  });
});

describe("vom Sammler in den Bericht (T110.21)", () => {
  it("der eigene Host misst höchstens einmal je Takt; die langsame Datei steht als warn-Alarm im Bericht", async () => {
    const ich = configuredHostId();
    const abgerufen: string[] = [];
    const eigene = quelle(ich, [{ text: ABZUG }, { text: LESERATE }]);
    // Der Bericht zeigt Hosts aus dem Soll: der eigene muss darin stehen, auch wo er nicht „omarchy“ heißt.
    const soll = { stand: "2026-12-28", hosts: [{ id: ich, label: ich }], backups: [], dienste: [] };
    const { netz, sammler, db } = await lager([{ ...eigene, art: "hub", abrufen: (auftrag) => (abgerufen.push(auftrag), eigene.abrufen(auftrag)) }], soll);
    await sammler.tick(ich);
    await sammler.leserateTick(ich);
    await sammler.leserateTick(ich);
    expect(abgerufen).toEqual(["abzug", "leserate"]);
    // Zwei gelungene Messungen stehen im Speicher, die zwei nicht lesbaren Dateien nicht.
    const zeilen = db.prepare("SELECT pfad, ts, bytes_pro_sek AS rate FROM netz_leserate ORDER BY pfad").all() as { pfad: string; ts: number; rate: number }[];
    expect(zeilen.map((z) => z.rate)).toEqual([11417198222, 2300000000]);
    // Dieselbe Messung einen Tag früher: damit ist die zweite Datei zweimal hintereinander langsam.
    db.prepare("INSERT INTO netz_leserate (host, pfad, ts, mtime_ms, bytes, mount, bytes_pro_sek) SELECT host, pfad, ts - ?, mtime_ms, bytes, mount, bytes_pro_sek FROM netz_leserate").run(TAG);
    const h = await hub({ netz });
    const host = NetzStateReport.parse((await h.get()).json()).hosts.find((x) => x.id === ich);
    expect(host?.alarms.filter((a) => a.kind === "read_slow")).toEqual([
      { kind: "read_slow", level: "warn", subject: "/mnt/modelle/deepseek-v4.1-flash-00002-of-00004.gguf", since: new Date(zeilen[0]!.ts - TAG).toISOString() },
    ]);
  });

  it("ein Host ohne Hub wird nicht nach Lesegeschwindigkeiten gefragt: sein Schlüssel liest eine Reihe", async () => {
    const nas = quelle("nas", [{ text: LESERATE }]);
    const { sammler, db } = await lager([nas]);
    await sammler.leserateTick("nas");
    expect(db.prepare("SELECT COUNT(*) AS n FROM netz_leserate").get()).toEqual({ n: 0 });
  });
});
