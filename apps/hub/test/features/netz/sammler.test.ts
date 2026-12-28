/**
 * EPIC-P110 T110.3 (ADR-0173): Speicher, Sammler und Sicht — ein Durchgang schreibt den Abzug samt Folgen
 * („seit“, CPU-Anteil, RAID-Fehler, Soll-Abweichung), ein Ausfall bleibt sichtbar, ein Neustart verliert nichts.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createNetzAbzugSammler, type NetzAbzugSammler } from "../../../src/features/netz/application/sammler.ts";
import { createNetzAbzugSicht, NETZ_MIN_FRIST_MS, NOCH_KEIN_ABZUG } from "../../../src/features/netz/application/sicht.ts";
import type { NetzQuelle, NetzSoll } from "../../../src/features/netz/application/ports.ts";
import { liesAbzug } from "../../../src/features/netz/infrastructure/abzug.ts";
import { createSqliteNetzStore } from "../../../src/features/netz/infrastructure/sqlite-netz-store.ts";
import { ABZUG } from "../../support/netz-abzug.ts";

const T0 = Date.UTC(2026, 11, 28, 12, 0, 0);
const MIN = 60_000;
const iso = (ms: number): string => new Date(ms).toISOString();
const TAKT = 60;

const SOLL: NetzSoll = {
  stand: "2026-12-28",
  hosts: [
    { id: "omarchy", label: "omarchy" },
    { id: "nas", label: "NAS" },
  ],
  backups: [],
  dienste: [
    { host: "omarchy", name: "Web", beschreibung: "", pruefung: { unit: "web.service" } },
    { host: "omarchy", name: "Agent-Bus", beschreibung: "", pruefung: { port: 18799 } },
    { host: "nas", name: "Wachhund", beschreibung: "", pruefung: { container: "wachhund" } },
  ],
};

/** Eine Quelle mit stellbarer Antwort: `text` wird zum Abzug, `fehler` geworfen. */
const quelle = (id: string, antwort: () => { text?: string; fehler?: string } | Promise<{ text?: string; fehler?: string }>, intervalSec = TAKT): NetzQuelle & { abrufe: number } => ({
  id,
  label: id,
  art: id === "omarchy" ? "hub" : "ssh",
  intervalSec,
  abrufe: 0,
  async abrufen() {
    this.abrufe += 1;
    const { text, fehler } = await antwort();
    if (fehler) throw new Error(fehler);
    return liesAbzug(text ?? ABZUG);
  },
});

const orden: string[] = [];
const offen: HubDatabase[] = [];
const sammler: NetzAbzugSammler[] = [];
afterEach(async () => {
  for (const s of sammler.splice(0)) s.stop();
  for (const db of offen.splice(0)) db.close();
  for (const ordner of orden.splice(0)) await rm(ordner, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Eine Datenbank je Test (im Speicher) oder eine Datei im Aufgabenordner, wenn „nach dem Öffnen“ zählt. */
async function lager(datei = false): Promise<{ db: HubDatabase; pfad: string | null }> {
  if (!datei) {
    const db = new HubDatabase(":memory:");
    offen.push(db);
    return { db, pfad: null };
  }
  const ordner = await mkdtemp(join(tmpdir(), "netz-lager-"));
  orden.push(ordner);
  const pfad = join(ordner, "hub.db");
  const db = new HubDatabase(pfad);
  offen.push(db);
  return { db, pfad };
}

function sammeln(db: HubDatabase, quellen: readonly NetzQuelle[], now: () => number) {
  const warnungen: string[] = [];
  const s = createNetzAbzugSammler({ store: createSqliteNetzStore(db), quellen, soll: SOLL, now, leseraten: () => [], logger: { warn: (message, fields) => warnungen.push(`${message} ${JSON.stringify(fields)}`) } });
  sammler.push(s);
  return { s, warnungen };
}

describe("Speicher und Sammler (EPIC-P110 T110.3, ADR-0173)", () => {
  it("ein Durchgang schreibt den Abzug: Dienste mit „seit“ vom Host, Sockets, RAID-Fehler und den Takt", async () => {
    const { db } = await lager();
    const jetzt = T0;
    const omarchy = quelle("omarchy", () => ({}));
    await sammeln(db, [omarchy], () => jetzt).s.tick("omarchy");
    expect(omarchy.abrufe).toBe(1);
    const stand = createSqliteNetzStore(db).stand("omarchy");
    expect(stand).toMatchObject({ ts: T0, intervalSec: TAKT });
    expect(stand?.abzug.modus).toBe("abzug");
    // Der Stand trägt die Dienste in fester Reihenfolge (nach Kennung) und die Sockets nach Port.
    expect(stand?.dienste.map((d) => d.id)).toEqual(["bad.service", "kaputt", "läuft", "web.service", "webhook.service", "worker-11"]);
    expect(stand?.dienste.find((d) => d.id === "web.service")).toEqual({
      id: "web.service",
      art: "unit",
      name: "Web   Server",
      status: "running",
      seitMs: Date.UTC(2026, 11, 22, 6, 0, 43),
      ramBytes: 1048576,
      cpuPercent: null,
      exitCode: null,
      beendetMs: null,
    });
    expect(stand?.dienste.find((d) => d.id === "bad.service")).toMatchObject({ art: "unit", name: "Kaputt", status: "failed", seitMs: Date.UTC(2026, 11, 28, 10, 13, 53), ramBytes: null });
    expect(stand?.dienste.find((d) => d.id === "webhook.service")).toMatchObject({ art: "user-unit", status: "running" });
    expect(stand?.dienste.find((d) => d.id === "worker-11")).toMatchObject({ art: "container", status: "stopped", exitCode: 0, seitMs: Date.UTC(2026, 11, 10, 15, 47, 52, 789) });
    expect(stand?.dienste.find((d) => d.id === "kaputt")).toMatchObject({ art: "container", status: "failed", exitCode: 3, beendetMs: Date.UTC(2026, 11, 10, 15, 47, 52, 684) });
    expect(stand?.dienste.find((d) => d.id === "läuft")).toMatchObject({ art: "container", status: "running", seitMs: Date.UTC(2026, 11, 2, 8), beendetMs: null });
    expect(stand?.sockets.map((s) => `${s.protokoll} ${s.adresse}:${s.port} ${s.welt} ${s.prozess}`)).toEqual([
      "tcp 0.0.0.0:22 true sshd",
      "udp 127.0.0.1:53 false null",
      "tcp :::80 true null",
      "tcp fe80::1:443 false null",
      "tcp 100.100.100.42:18799 false null",
    ]);
    expect(stand?.raid).toEqual([{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: T0 }]);
    // Soll/Ist gleich mitgeführt: Web läuft, der Agent-Bus lauscht auf 18799; NAS hat keinen Abzug.
    const store = createSqliteNetzStore(db);
    expect(store.sollFehltSeit("omarchy", "Web")).toBeNull();
    expect(store.sollFehltSeit("omarchy", "Agent-Bus")).toBeNull();
    expect(store.sollFehltSeit("nas", "Wachhund")).toBeNull();
  });

  it("der zweite Abzug rechnet den CPU-Anteil, lässt „seit“ stehen, solange der Zustand gleich ist, und räumt Fortgefallenes auf", async () => {
    const { db } = await lager();
    let jetzt = T0;
    let text = ABZUG;
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text }))], () => jetzt);
    const store = createSqliteNetzStore(db);
    await s.tick("omarchy");
    jetzt += MIN;
    text = ABZUG.replace("|1048576|5000000000", "|2097152|8000000000").replace("bad.service|failed|Kaputt|-|Mon 2026-12-28 10:13:53 UTC|-|5784000", "bad.service|active|Kaputt|Tue 2026-12-28 12:00:30 UTC|-|5784000").replace("|0.0.0.0:22|", "|0.0.0.0:2222|");
    await s.tick("omarchy");
    const stand = store.stand("omarchy");
    // 3 s Rechenzeit in 60 s: 5 %; die Spanne zählt vom vorigen Abzug, nicht von „seit“.
    expect(stand?.dienste.find((d) => d.id === "web.service")).toMatchObject({ status: "running", seitMs: Date.UTC(2026, 11, 22, 6, 0, 43), ramBytes: 2097152, cpuPercent: 5 });
    expect(stand?.dienste.find((d) => d.id === "bad.service")).toMatchObject({ status: "running", seitMs: Date.UTC(2026, 11, 28, 12, 0, 30) });
    expect(stand?.dienste.find((d) => d.id === "läuft")?.cpuPercent).toBeNull();
    expect(stand?.sockets.filter((s) => s.port === 22)).toEqual([]);
    expect(stand?.sockets.filter((s) => s.port === 2222)).toHaveLength(1);
    expect(stand?.ts).toBe(T0 + MIN);
  });

  it("zu kurz für einen CPU-Anteil (unter 10 s) und ein Zähler, der zurückging, melden nichts — keine negative Zahl", async () => {
    const { db } = await lager();
    let jetzt = T0;
    let text = ABZUG;
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text }))], () => jetzt);
    const store = createSqliteNetzStore(db);
    await s.tick("omarchy");
    jetzt += 5_000;
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.dienste.find((d) => d.id === "web.service")?.cpuPercent).toBeNull();
    jetzt += MIN;
    text = ABZUG.replace("|1048576|5000000000", "|1048576|1000");
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.dienste.find((d) => d.id === "web.service")?.cpuPercent).toBeNull();
  });

  it("ein RAID, das wieder Redundanz hat, verschwindet aus den Fehlern; fehlt der mdstat-Abschnitt, bleibt der letzte Stand", async () => {
    const { db } = await lager();
    let text = ABZUG;
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text }))], () => T0);
    const store = createSqliteNetzStore(db);
    const zeilen = ABZUG.split("\n");
    // Der Abschnitt ohne Array: der Host hat kein RAID.
    const ohneArray = zeilen.filter((zeile) => !/^md2|blocks super|bitmap:/.test(zeile));
    await s.tick("omarchy");
    text = ABZUG.replace("[2/1] [U_]", "[2/2] [UU]");
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.raid).toEqual([]);
    text = ohneArray.join("\n");
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.raid).toEqual([]);
    text = ABZUG;
    await s.tick("omarchy");
    // Fehlt der Abschnitt ganz (etwa eine ältere Sonde), weiß der Hub nichts übers RAID — der Fehler bleibt stehen.
    text = ohneArray.filter((zeile) => zeile !== "@@ dateisystem/mdstat").join("\n");
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.raid).toEqual([{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: T0 }]);
  });

  it("ein Ausfall bleibt als Meldung des Hosts stehen, der letzte Stand bleibt lesbar; ein gelungener Abzug räumt ihn auf", async () => {
    const { db } = await lager();
    let jetzt = T0;
    let antwort: { text?: string; fehler?: string } = {};
    const { s, warnungen } = sammeln(db, [quelle("nas", () => antwort)], () => jetzt);
    const store = createSqliteNetzStore(db);
    await s.tick("nas");
    expect(store.ausfall("nas")).toBeNull();
    antwort = { fehler: "ssh: connect to host nas port 22: Connection refused" };
    jetzt += 5 * MIN;
    await s.tick("nas");
    await s.tick("nas");
    expect(store.ausfall("nas")).toEqual({ ts: T0 + 5 * MIN, fehler: "ssh: connect to host nas port 22: Connection refused" });
    expect(store.stand("nas")?.ts).toBe(T0);
    expect(store.hosts()).toEqual(["nas"]);
    // Gleicher Fehler zweimal: eine Warnung — nicht je Durchgang.
    expect(warnungen).toHaveLength(1);
    expect(warnungen[0]).toContain('{"host":"nas","error":"ssh: connect to host nas port 22: Connection refused"}');
    antwort = {};
    await s.tick("nas");
    expect(store.ausfall("nas")).toBeNull();
    expect(store.stand("nas")?.ts).toBe(T0 + 5 * MIN);
  });

  it("liest der Schlüssel eines Hosts eine andere Reihe als die verlangte, ist das ein Ausfall mit der Meldung", async () => {
    const { db } = await lager();
    const { s } = sammeln(db, [quelle("nas", () => ({ text: ABZUG.replace("modus=abzug", "modus=nacht") }))], () => T0);
    const store = createSqliteNetzStore(db);
    await s.tick("nas");
    expect(store.stand("nas")).toBeNull();
    expect(store.ausfall("nas")?.fehler).toBe("der Schlüssel liest nur die Reihe „nacht“");
  });

  it("Soll/Ist: ein Dienst fehlt seit dem ersten Abzug, der ihn fehlte; läuft er wieder, ist die Abweichung weg", async () => {
    const { db } = await lager();
    let jetzt = T0;
    let text = ABZUG;
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text }))], () => jetzt);
    const store = createSqliteNetzStore(db);
    await s.tick("omarchy");
    jetzt += MIN;
    text = ABZUG.replace("web.service|active|", "web.service|failed|").replace("100.100.100.42%tailscale0:18799", "100.100.100.42%tailscale0:18798");
    await s.tick("omarchy");
    expect(store.sollFehltSeit("omarchy", "Web")).toBe(T0 + MIN);
    expect(store.sollFehltSeit("omarchy", "Agent-Bus")).toBe(T0 + MIN);
    jetzt += MIN;
    await s.tick("omarchy");
    expect(store.sollFehltSeit("omarchy", "Web")).toBe(T0 + MIN);
    text = ABZUG;
    await s.tick("omarchy");
    expect(store.sollFehltSeit("omarchy", "Web")).toBeNull();
    expect(store.sollFehltSeit("omarchy", "Agent-Bus")).toBeNull();
  });

  it("Soll/Ist: was der Abzug nicht lesen konnte, fehlt nicht — eine stumme Quelle ergibt keine Abweichung", async () => {
    const { db } = await lager();
    // Kein systemd auf dem Host: die Unit-Liste ist stumm, der Dienst „Web“ kann dort nicht fehlen.
    const stumm = ABZUG.split("\n").flatMap((zeile) => (zeile === "@@ dienste/unit" ? [zeile, "! kein systemd"] : /^(web|bad)\.service\|/.test(zeile) ? [] : [zeile])).join("\n");
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text: stumm }))], () => T0);
    const store = createSqliteNetzStore(db);
    await s.tick("omarchy");
    expect(store.stand("omarchy")?.dienste.map((d) => d.id)).not.toContain("web.service");
    expect(store.sollFehltSeit("omarchy", "Web")).toBeNull();
    expect(store.sollFehltSeit("omarchy", "Agent-Bus")).toBeNull();
    // „kein Docker“ dagegen heißt: der Container kann dort nicht laufen — das ist ein Fehlen.
    const nas = quelle("nas", () => ({ text: ABZUG.replace(/c0ffee00000000000001[\s\S]*/, "! kein Docker") }));
    const s2 = sammeln(db, [nas], () => T0);
    await s2.s.tick("nas");
    expect(store.sollFehltSeit("nas", "Wachhund")).toBe(T0);
  });

  it("ein Durchgang, der hängt, stapelt sich nicht: der zweite Aufruf wartet nicht und liest nichts", async () => {
    const { db } = await lager();
    let weiter!: () => void;
    const antwort = new Promise<void>((aufloesen) => (weiter = aufloesen));
    const q = quelle("nas", () => antwort.then(() => ({})));
    const { s } = sammeln(db, [q], () => T0);
    const erster = s.tick("nas");
    await s.tick("nas");
    expect(q.abrufe).toBe(1);
    weiter();
    await erster;
    expect(q.abrufe).toBe(1);
    expect(createSqliteNetzStore(db).stand("nas")?.ts).toBe(T0);
  });

  it("nach dem Öffnen einer geschlossenen Datenbank steht der Stand noch: Dienste, „seit“, RAID-Fehler und Soll-Abweichung", async () => {
    const { db, pfad } = await lager(true);
    let text = ABZUG;
    const { s } = sammeln(db, [quelle("omarchy", () => ({ text }))], () => T0);
    text = ABZUG.replace("100.100.100.42%tailscale0:18799", "100.100.100.42%tailscale0:18798");
    await s.tick("omarchy");
    s.stop();
    db.close();
    offen.pop();
    const wieder = new HubDatabase(pfad!);
    offen.push(wieder);
    const stand = createSqliteNetzStore(wieder).stand("omarchy");
    expect(stand).toMatchObject({ ts: T0, intervalSec: TAKT });
    expect(stand?.dienste.map((d) => d.id)).toContain("web.service");
    expect(stand?.raid).toEqual([expect.objectContaining({ name: "md2", seitMs: T0 })]);
    expect(createSqliteNetzStore(wieder).sollFehltSeit("omarchy", "Agent-Bus")).toBe(T0);
  });
});

describe("Sicht auf den letzten Abzug (ADR-0173)", () => {
  async function sichtMit(quellen: NetzQuelle[]) {
    const { db } = await lager();
    let jetzt = T0;
    const { s } = sammeln(db, quellen, () => jetzt);
    return { s, sicht: createNetzAbzugSicht(createSqliteNetzStore(db), () => jetzt), weiter: (ms: number) => (jetzt += ms) };
  }

  it("ohne Abzug „noch kein Abzug“; mit aktuellem Abzug kein Fehler; älter als das Zweifache des Takts „keine Antwort seit …“", async () => {
    const { sicht, s, weiter } = await sichtMit([quelle("omarchy", () => ({}), 120)]);
    expect(sicht.host("omarchy")).toEqual({ gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] });
    expect(sicht.hosts()).toEqual([]);
    await s.tick("omarchy");
    weiter(120_000 * 2);
    expect(sicht.host("omarchy")).toMatchObject({ gesammeltUm: iso(T0), fehler: null });
    expect(sicht.host("omarchy")?.meldungen).toEqual([]);
    weiter(1);
    expect(sicht.host("omarchy")).toMatchObject({ gesammeltUm: iso(T0), fehler: "keine Antwort seit 240 s", dienste: expect.any(Array) });
  });

  it("kurzer Takt: die Frist ist mindestens 30 s; die Meldung des letzten scheiternden Abzugs steht vor dem Alter", async () => {
    const { sicht, s, weiter } = await sichtMit([quelle("omarchy", () => ({}), 5)]);
    await s.tick("omarchy");
    weiter(NETZ_MIN_FRIST_MS);
    expect(sicht.host("omarchy")?.fehler).toBeNull();
    weiter(1);
    expect(sicht.host("omarchy")?.fehler).toBe("keine Antwort seit 30 s");
    let antwort: { fehler?: string } = {};
    const nas = quelle("nas", () => antwort);
    const n = await sichtMit([nas]);
    await n.s.tick("nas");
    antwort = { fehler: "Permission denied (publickey)" };
    n.weiter(MIN);
    await n.s.tick("nas");
    expect(n.sicht.host("nas")).toMatchObject({ gesammeltUm: iso(T0), fehler: "Permission denied (publickey)" });
  });

  it("die Meldungen des Abzugs sind die Gründe seiner stummen Quellen, jede nur einmal", async () => {
    const stumm = ABZUG.replace("@@ dienste/container", "@@ dienste/container\n! Cannot connect to the Docker daemon").replace("@@ ports", "@@ ports\n! Cannot connect to the Docker daemon");
    const { sicht, s } = await sichtMit([quelle("omarchy", () => ({ text: stumm }))]);
    await s.tick("omarchy");
    expect(sicht.host("omarchy")?.meldungen).toEqual(["Cannot connect to the Docker daemon"]);
  });
});
