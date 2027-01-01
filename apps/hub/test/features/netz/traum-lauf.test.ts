/**
 * EPIC-P110 T110.11–T110.13: der tägliche Traumlauf. AC-P110-12: Außerhalb der Allowlist entsteht nur eine
 * Freigabe, ausgeführt wird nichts ohne Ja.
 */
import { describe, expect, it } from "vitest";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createTraumLauf, type TraumFreigaben, type TraumLaufDeps } from "../../../src/features/netz/application/traum-lauf.ts";
import { berichtNotiz, freigabeKlasse, laufFaellig, type TraumFix } from "../../../src/features/netz/domain/traum-fix.ts";
import { createSqliteTraumStore } from "../../../src/features/netz/infrastructure/traum-store.ts";

const HOST = "omarchy";
/** Ortszeit, damit die Stunde der Fälligkeit in jeder Zeitzone dieselbe ist. */
const um = (tag: number, stunde: number): Date => new Date(2026, 11, tag, stunde, 0);

function aufbau(opts: { autofix?: boolean } = {}) {
  const db = new HubDatabase(":memory:");
  let jetzt = um(28, 5);
  const freigaben: { id: string; session: string; klasse: string; plan: string; fix: TraumFix; status: string; genommen: boolean }[] = [];
  const ausgefuehrt: TraumFix[] = [];
  const notizen: string[] = [];
  const port: TraumFreigaben = {
    anlegen: (session, klasse, plan, _frist, fix) => {
      const id = `f${freigaben.length + 1}`;
      freigaben.push({ id, session, klasse, plan, fix, status: "pending", genommen: false });
      return id;
    },
    status: (id) => freigaben.find((f) => f.id === id)?.status ?? null,
    uebernehmen: (id) => {
      const f = freigaben.find((x) => x.id === id);
      if (!f || f.status !== "approved" || f.genommen) return null;
      f.genommen = true;
      return f.fix;
    },
    abschliessen: () => undefined,
  };
  const pruefungen: Date[] = [];
  const stand = () => ({ enabled: true, datum: null, quelle: "lokal" as const, stunde: 2, modell: "", checkedAt: null, failed: false, issues: [] });
  const deps: TraumLaufDeps = {
    pakete: { modelle: async () => [], read: stand, save: async () => stand(), tick: async () => void pruefungen.push(jetzt) },
    hostId: HOST,
    sollUnits: new Set(),
    reader: { report: () => ({ generatedAt: jetzt.toISOString(), befunde: [], truncated: 0, ohneNachtlauf: [], meldungen: [] }) },
    abzug: {
      hosts: () => [HOST],
      host: () => ({ gesammeltUm: null, fehler: null, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] }),
      sollFehltSeit: () => null,
      leseBefunde: () => [],
      nacht: () => ({ ts: 0, tmp: [{ pfad: "/tmp/agent-1", bytes: 1, zeitMs: 0 }], bak: [{ pfad: "/home/x/a.bak-1", bytes: 7, zeitMs: 5000 }], logs: [], journalBytes: null, fstab: [], mounts: [], fehlkonfig: [], meldungen: [] }),
    },
    store: createSqliteTraumStore(db),
    freigaben: port,
    ausfuehrer: { ausfuehren: async (fix) => (ausgefuehrt.push(fix), { ok: true, ausgabe: "gut" }) },
    notiz: async (_datum, text) => void notizen.push(text),
    autofix: opts.autofix ?? false,
    stunde: 4,
    alarme: () => [{ kind: "read_slow", level: "warn", subject: "/m/modell.gguf", since: "2026-12-27T04:00:00.000Z" }],
    now: () => jetzt,
    logger: { warn: () => undefined },
  };
  return { deps, pruefungen, lauf: createTraumLauf(deps), freigaben, ausgefuehrt, notizen, stelle: (d: Date) => (jetzt = d) };
}

describe("Traumlauf (T110.11–T110.13)", () => {
  it("vor 04:00 passiert nichts, danach genau ein Lauf je Tag", async () => {
    const a = aufbau();
    a.stelle(um(28, 3));
    await a.lauf.tick();
    expect(a.freigaben).toHaveLength(0);
    a.stelle(um(28, 4));
    await a.lauf.tick();
    await a.lauf.tick();
    expect(a.lauf.traeume().laeufe.map((l) => l.datum)).toEqual(["2026-12-28"]);
    expect(a.notizen).toHaveLength(1);
    expect(a.pruefungen).toEqual([um(28, 3), um(28, 4), um(28, 4)]);
  });

  it("AC-P110-12: ohne Ja läuft nichts — je Vorhaben eine Freigabe unter der Kennung des Laufs, Löschen als destruktiv", async () => {
    const a = aufbau();
    await a.lauf.tick();
    expect(a.ausgefuehrt).toEqual([]);
    expect(a.freigaben.map((f) => [f.session, f.klasse, f.fix.art])).toEqual([
      ["traum-2026-12-28", "write", "datei-neu-schreiben"],
      ["traum-2026-12-28", "destructive", "datei-loeschen"],
    ]);
    expect(a.freigaben[0]!.plan).toContain("Rückweg:");
    expect(a.freigaben[0]!.plan).toContain("Risiko:");
  });

  it("mit eingeschalteter Allowlist läuft nur sie selbsttätig", async () => {
    const a = aufbau({ autofix: true });
    await a.lauf.tick();
    expect(a.ausgefuehrt.map((f) => f.art)).toEqual(["tmp-aufraeumen"]);
    expect(a.lauf.traeume().aktionen.find((x) => x.ausloeser === "allowlist")).toMatchObject({ zustand: "erledigt", ausgabe: "gut" });
  });

  it("nach dem Ja läuft der Fix genau einmal und steht im Protokoll; ohne Ja nicht", async () => {
    const a = aufbau();
    await a.lauf.tick();
    expect(a.lauf.freigegeben("f1").ok).toBe(false);
    a.freigaben[0]!.status = "approved";
    expect(a.lauf.freigegeben("f1").ok).toBe(true);
    expect(a.lauf.freigegeben("f1").ok).toBe(false);
    await a.lauf.abwarten();
    expect(a.ausgefuehrt.map((f) => f.art)).toEqual(["datei-neu-schreiben"]);
    expect(a.lauf.traeume().aktionen.find((x) => x.art === "datei-neu-schreiben")).toMatchObject({ zustand: "erledigt" });
  });

  it("fragt nicht doppelt: offen ruht, nach einem Nein eine Woche, auch nach Ablauf eine Woche", async () => {
    const a = aufbau();
    await a.lauf.tick();
    a.stelle(um(29, 5));
    await a.lauf.tick();
    expect(a.freigaben).toHaveLength(2);
    a.freigaben[0]!.status = "rejected";
    a.freigaben[1]!.status = "timed_out";
    a.stelle(um(30, 5));
    await a.lauf.tick();
    expect(a.freigaben).toHaveLength(2);
    a.stelle(um(35, 5));
    await a.lauf.tick();
    expect(a.freigaben.slice(2).map((f) => f.fix.art)).toEqual(["datei-neu-schreiben", "datei-loeschen"]);
  });

  it("bietet nur ausgefallene Benutzer-Units des eigenen Solls an", async () => {
    const { deps, freigaben } = aufbau();
    const ids = ["rollout.service", "dauer.service", "gesund.service"];
    const host = deps.abzug.host(HOST);
    deps.abzug.host = () => ({ ...host, dienste: ids.map((id) => ({
      id, name: id, art: "user-unit", status: id === "gesund.service" ? "running" : "failed",
      seitMs: null, ramBytes: null, cpuPercent: null, exitCode: null, beendetMs: null,
    })) });
    deps.alarme = () => ids.map((subject) => ({ kind: "service_failed", level: "crit", subject, since: um(27, 4).toISOString() }));
    const lauf = createTraumLauf({ ...deps, sollUnits: new Set(ids.slice(1)) });
    await lauf.tick();
    expect(freigaben.filter((f) => f.fix.art === "unit-neustart").map((f) => f.fix))
      .toEqual([{ art: "unit-neustart", unit: "dauer.service" }]);
  });

  it("Fälligkeit, Klasse und Notiz", () => {
    expect(laufFaellig(um(28, 4), 4, "2026-12-27")).toBe("2026-12-28");
    expect(laufFaellig(um(28, 4), 4, "2026-12-28")).toBeNull();
    expect(freigabeKlasse({ art: "unit-neustart", unit: "a.service" })).toBe("write");
    const notiz = berichtNotiz("2026-12-28", [{ reihe: "ssd", host: "h", stufe: "warn", gegenstand: "/a|b", befund: "langsam", vorschlag: null }], 1, 0, []);
    expect(notiz).toContain("1 Befunde, davon 0 kritisch und 1 Warnungen.");
    expect(notiz).toContain("| warn | h | ssd | /a\\|b | langsam |");
  });
});
