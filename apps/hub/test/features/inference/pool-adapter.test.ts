import assert from "node:assert/strict";
import { it } from "vitest";
import { InferenceSnapshot as SnapshotSchema, InferenceSourceList as SourceListSchema, type PoolModell, type PoolModellKurz } from "@ancientvoid/contracts";
import { createInferenceTracker } from "../../../src/features/inference/application/tracker.ts";
import { BRUECKE_KENNUNG } from "../../../src/features/inference/application/pool-adapter.ts";
import { storeDeps } from "./inference.support.ts";

/**
 * EPIC-P131 T131.7 (ADR-0184 §8): der Adapter `pool`. Ein Konfigurationseintrag — die Brücke auf
 * Loopback — wird zu einer Quelle je Katalogmodell; nicht geladen braucht keinen Abruf; tok/s kommt
 * aus den Zählern der Engine (nie Stücke/s im Feld `decodeTokS`); fällt die Brücke aus, tragen alle
 * Töchter denselben Satz und Halogen bleibt grün (AC-P131-11); die Verteilungen überleben einen
 * Neustart im Request-Store (AC-P131-12).
 */

const BASE = "http://127.0.0.1:18340";
const ISO = "2026-12-29T14:00:00.000Z";

const MUSE: PoolModellKurz = { id: "muse-glimmer-1.5-30b-uncensored", label: "Muse Glimmer 1.5 30B", zustand: "verfügbar", grund: null, seit: null, letzt: null, giB: { belegt: null, plan: 24 }, kontext: 65536, live: null, laufend: null };
const GEMMA: PoolModellKurz = { id: "gemma-4-12b", label: "Gemma 4 12B", zustand: "verfügbar", grund: null, seit: null, letzt: null, giB: { belegt: null, plan: 24 }, kontext: 160768, live: null, laufend: null };
const QWEN: PoolModellKurz = { id: "qwen4-35b", label: "Qwen4 35B A3B", zustand: "verfügbar", grund: null, seit: null, letzt: null, giB: { belegt: null, plan: 46 }, kontext: 131072, live: null, laufend: null };

const detail = (kurz: PoolModellKurz, extra: Partial<PoolModell> = {}): PoolModell => ({
  ...kurz,
  zaehler: null, histogramm: null, kv: null, sonde: { metrics: null, health: null, usageStrom: "nicht_gefragt" }, wortlaut: null, antworten: [],
  ...extra,
});

/** Die Brücke als Attrappe: Liste und Details, Kennung wie das Original, jeder Abruf gezählt. */
function bruecke(start: { modelle: PoolModellKurz[]; details?: Record<string, PoolModell> }) {
  const stand = { modelle: start.modelle, details: start.details ?? {} };
  const abrufe: { url: string; authorization: string | undefined }[] = [];
  let antwort: "ok" | "503" = "ok";
  const httpGet = async (url: string, init?: { headers?: Record<string, string> }) => {
    const authorization = init?.headers?.authorization;
    abrufe.push({ url, authorization });
    if (antwort !== "ok") return { status: 503, ok: false, text: async () => "" };
    if (authorization !== `Bearer ${BRUECKE_KENNUNG}`) return { status: 403, ok: false, text: async () => "" };
    if (url === `${BASE}/v1/status`) return { status: 200, ok: true, text: async () => JSON.stringify({ erzeugt: ISO, alterS: 0, modelle: stand.modelle }) };
    const id = decodeURIComponent(url.slice(`${BASE}/v1/status/`.length));
    const modell = stand.details[id];
    return modell
      ? { status: 200, ok: true, text: async () => JSON.stringify({ erzeugt: ISO, alterS: 0, modell }) }
      : { status: 404, ok: false, text: async () => "" };
  };
  const kaputt = (v: boolean): void => void (antwort = v ? "503" : "ok");
  return { httpGet, abrufe, stand, kaputt };
}

function tracker(b: ReturnType<typeof bruecke>, extra: { storeFile?: string; dateien?: Map<string, string>; uhr?: { ms: number } } = {}) {
  const dateien = extra.dateien;
  const uhr = extra.uhr ?? { ms: Date.parse(ISO) };
  const quelle = dateien
    ? { readFile: async (p: string) => dateien.get(p) ?? null, appendFile: async (p: string, d: string) => void dateien.set(p, (dateien.get(p) ?? "") + d) }
    : { readFile: async () => null, appendFile: async () => {} };
  const httpGet = async (url: string, init?: { headers?: Record<string, string> }) => (url.startsWith(BASE) ? b.httpGet(url, init) : { status: 200, ok: true, text: async () => (url.includes("halo") ? "halogen:requests_total 40\n" : "") });
  return createInferenceTracker(
    { httpGet, ...quelle, now: () => new Date(uhr.ms), logger: { info() {}, warn() {}, error() {} } },
    [
      { id: "evo", kind: "pool", url: `${BASE}/`, label: "Evo" },
      { id: "halo", kind: "halogen", url: "http://halo/metrics" },
    ],
    { storeFile: extra.storeFile ?? "r.jsonl", windowHours: 24, timeoutMs: 2_000 },
  );
}

it("Pool-Adapter: ein Eintrag wird zu einer Quelle je Katalogmodell — nicht geladen braucht nur den Listen-Abruf", async () => {
  const b = bruecke({ modelle: [MUSE, GEMMA, QWEN] });
  const t = tracker(b);
  await t.tickNow();
  assert.deepEqual(b.abrufe.map((a) => a.url), [`${BASE}/v1/status`], "ein Listen-Abruf für alle Modelle, kein Detail für nicht geladene");
  assert.ok(b.abrufe.every((a) => a.authorization === `Bearer ${BRUECKE_KENNUNG}`), "die öffentliche Kennung der Brücke");
  const liste = SourceListSchema.parse(t.sources());
  assert.deepEqual(liste.quellen.map((q) => q.id).sort(), ["evo:gemma-4-12b", "evo:muse-glimmer-1.5-30b-uncensored", "evo:qwen4-35b", "halo"]);
  const gemma = liste.quellen.find((q) => q.id === "evo:gemma-4-12b")!;
  assert.equal(gemma.kind, "pool");
  assert.deepEqual(gemma.pool, { zustand: "verfügbar", grund: null, seit: null, belegtGiB: null, planGiB: 24 }, "Planwert auch ungeladen");
  const snap = SnapshotSchema.parse(t.snapshot("evo:gemma-4-12b"));
  assert.equal(snap.kind, "pool");
  assert.equal(snap.live, null, "nicht geladen: kein Live-Wert, keine Nullen");
  assert.equal(snap.engine.model, "Gemma 4 12B");
  assert.equal(snap.engine.maxContext, 160768);
  assert.ok(snap.hinweise.some((h) => h === "models: nicht geladen — im Katalog, kein Prozess"), snap.hinweise.join(" | "));
  assert.ok(!snap.hinweise.some((h) => /nicht erreichbar/.test(h)), snap.hinweise.join(" | "));
  assert.equal(t.snapshot("evo"), null, "der Elterneintrag selbst hat keinen Snapshot");
});

it("Wechsel lädt → aktiv → Antwort: Zustand je Takt, Detail erst ab lädt, tok/s aus der Tafel, Fenster-Rate aus Zähler-Deltas", async () => {
  const b = bruecke({ modelle: [MUSE, GEMMA, QWEN] });
  const uhr = { ms: Date.parse(ISO) };
  const t = tracker(b, { uhr });
  await t.tickNow();
  const ladend: PoolModellKurz = { ...GEMMA, zustand: "lädt", seit: ISO, giB: { belegt: null, plan: 24 } };
  b.stand.modelle = [ladend, MUSE, QWEN];
  b.stand.details[GEMMA.id] = detail(ladend);
  await t.tickNow();
  let snap = SnapshotSchema.parse(t.snapshot("evo:gemma-4-12b"));
  assert.equal(snap.pool?.zustand, "lädt");
  assert.equal(snap.live?.state, "lädt");
  assert.ok(snap.hinweise.some((h) => h.startsWith("lädt seit")), snap.hinweise.join(" | "));
  assert.ok(b.abrufe.some((a) => a.url === `${BASE}/v1/status/gemma-4-12b`), "Detail erst, wenn das Modell nicht nur „verfügbar“ ist");

  const aktiv: PoolModellKurz = { ...GEMMA, zustand: "aktiv", seit: ISO, letzt: ISO, giB: { belegt: 21.8, plan: 24 }, live: { aktiv: 1, phase: "execute", alterAktivS: 11.2, wartende: 0, tempoTokS: 52.3, tempoStueckeS: 51.9 }, laufend: { seitS: 12.5, erstesNachS: 1.02, stuecke: 611 } };
  const zähler = { anfragen: 19, abgeschlossen: 18, abgelehnt: 0, fehlgeschlagen: 0, eingabeToken: 122035, ausgabeToken: 6996 };
  b.stand.modelle = [MUSE, aktiv, QWEN];
  b.stand.details[GEMMA.id] = detail(aktiv, {
    zaehler: zähler,
    histogramm: { erstesS: { anzahl: 18, summeS: 257.2 }, dauerS: { anzahl: 18, summeS: 412.9 } },
    kv: { residentToken: 52608, kapazitaetToken: 65536 },
    sonde: { metrics: { status: 200, form: "prometheus" }, health: { status: 200, form: "json" }, usageStrom: "ja" },
    antworten: [{ id: "1-0", at: ISO, dauerS: 9.7, erstesNachS: 1.02, stuecke: 611, eingabeToken: 122035, ausgabeToken: 484, finish: "stop" }],
  });
  await t.tickNow();
  snap = SnapshotSchema.parse(t.snapshot("evo:gemma-4-12b"));
  assert.equal(snap.pool?.zustand, "aktiv");
  assert.equal(snap.live?.decodeTokS, 52.3, "tok/s aus dem Delta der Engine, wie die Tafel es rechnet");
  assert.equal(snap.live?.phase, "execute");
  assert.equal(snap.live?.elapsedS, 12.5);
  assert.equal(snap.live?.ttftS, 1.02, "Zeit bis zum ersten Stück der letzten Antwort, aus dem Stromweg");
  assert.equal(snap.hardware?.vramUsedBytes, Math.round(21.8 * 2 ** 30));
  assert.equal(snap.cache?.poolBelegung, 0.803);
  assert.equal(snap.totals?.requests, 19);
  assert.equal(snap.totals?.window, null, "erste Lesung: noch kein Delta");
  assert.equal(snap.requests.length, 1);
  assert.equal(snap.requests[0]?.decodeTokS, 55.8, "Zeile je Antwort: Token der Engine durch Dekodierzeit (484 / 8,68 s)");
  assert.ok(snap.perf, "Stromweg liefert Einzel-Requests → Verteilung");
  assert.ok(snap.hinweise.some((h) => h.startsWith("Antwort läuft seit 12,5 s, erstes Stück nach 1,02 s")), snap.hinweise.join(" | "));
  assert.equal(snap.hinweise.filter((h) => h.startsWith("usage_strom:")).length, 1, "die Tafel beantwortet usage_strom — die allgemeine Bewertung schweigt dazu");
  assert.deepEqual(snap.history.decodeTokS, [52.3], "Verlauf der Echtzeit-Rate");

  b.stand.details[GEMMA.id] = detail(aktiv, { ...b.stand.details[GEMMA.id], zaehler: { ...zähler, anfragen: 20, abgeschlossen: 19, eingabeToken: 122135, ausgabeToken: 7048 } });
  uhr.ms += 2_000; // die nächste Lesung der Engine zwei Sekunden später
  await t.tickNow();
  snap = SnapshotSchema.parse(t.snapshot("evo:gemma-4-12b"));
  assert.equal(snap.totals?.window?.seconds, 2);
  assert.equal(snap.totals?.window?.output, 52);
  assert.equal(snap.totals?.window?.decodeTokS, 26, "Fenster-Rate: 52 Token in 2 s");
  assert.deepEqual(snap.history.decodeTokS, [52.3, 52.3]);
  assert.equal(SourceListSchema.parse(t.sources()).quellen.find((q) => q.id === "evo:gemma-4-12b")?.kurz.decodeTokS, 52.3, "der Chip trägt die Echtzeit-Rate");
});

it("Brücke weg: alle evo:* tragen denselben Fehlersatz mit Host, Halogen bleibt grün, die Töchter bleiben sichtbar (AC-P131-11)", async () => {
  const b = bruecke({ modelle: [MUSE, GEMMA, QWEN] });
  const t = tracker(b);
  await t.tickNow();
  b.kaputt(true);
  await t.tickNow();
  const liste = SourceListSchema.parse(t.sources());
  const töchter = liste.quellen.filter((q) => q.id.startsWith("evo:"));
  assert.equal(töchter.length, 3, "keine Tochter verschwindet");
  assert.deepEqual(
    [...new Set(töchter.map((q) => (q.status.ok ? "" : q.status.error)))],
    ["Modell-Dienst „Evo“ auf 127.0.0.1:18340 meldet HTTP 503 — belegt oder überlastet; Messwerte sind gerade nicht verfügbar."],
  );
  assert.equal(liste.quellen.find((q) => q.id === "halo")?.status.ok, true, "Halogen ist eine eigene Quelle und bleibt grün");
  b.kaputt(false);
  await t.tickNow();
  assert.ok(SourceListSchema.parse(t.sources()).quellen.filter((q) => q.id.startsWith("evo:")).every((q) => q.status.ok), "Comeback: alle Töchter wieder grün");
});

it("Brücke weg vor dem ersten Abruf: der Elterneintrag zeigt den Fehler, statt dass niemand erscheint", async () => {
  const b = bruecke({ modelle: [MUSE] });
  b.kaputt(true);
  const t = tracker(b);
  await t.tickNow();
  const liste = SourceListSchema.parse(t.sources());
  assert.deepEqual(liste.quellen.map((q) => q.id), ["evo", "halo"]);
  const fehler = liste.quellen[0]!.status;
  assert.ok(!fehler.ok && /Modell-Dienst „Evo“ auf 127\.0\.0\.1:18340/.test(fehler.error));
});

it("Recovery: ein neuer Tracker mit demselben Store hat die Verteilungen aus der JSONL (AC-P131-12)", async () => {
  const s = storeDeps();
  const antworten = [1, 2, 3].map((i) => ({ id: `${i}-0`, at: ISO, dauerS: 2 + i, erstesNachS: 0.5, stuecke: 50 * i, eingabeToken: null, ausgabeToken: null, finish: "stop" }));
  const b = bruecke({ modelle: [{ ...GEMMA, zustand: "aktiv", giB: { belegt: 7.5, plan: 24 } }], details: { [GEMMA.id]: detail({ ...GEMMA, zustand: "aktiv", giB: { belegt: 7.5, plan: 24 } }, { antworten }) } });
  const erste = tracker(b, { storeFile: "r.jsonl", dateien: s.dateien });
  await erste.tickNow();
  assert.equal((s.dateien.get("r.jsonl") ?? "").split("\n").filter(Boolean).length, 3, "drei Zeilen im Store, mit der Modell-ID als Quelle");
  // Nach dem Neustart meldet die Tafel das Modell als verfügbar — die Antworten sind nur noch im Store.
  b.stand.modelle = [GEMMA];
  b.stand.details = {};
  const zweite = tracker(b, { storeFile: "r.jsonl", dateien: s.dateien });
  // Der Hub lädt den Store beim Start (K7); `start()` liest ihn nebenher, ein Takt später steht er.
  zweite.start();
  await new Promise((fertig) => setTimeout(fertig, 20));
  await zweite.tickNow();
  zweite.stop();
  const snap = SnapshotSchema.parse(zweite.snapshot("evo:gemma-4-12b"));
  assert.equal(snap.requests.length, 3, "die Zeilen kommen aus dem Store, nicht aus der Tafel");
  assert.equal(snap.perf?.ttft[0]?.n, 3, `Verteilung (Zeit bis zum ersten Stück) aus dem Store: ${JSON.stringify(snap.perf?.ttft)}`);
});

it("Sperre und Stücke/s: gesperrt mit Grund und Wortlaut im Hinweis; Stücke/s stehen nie im Feld decodeTokS (AC-P131-5, PM131-1)", async () => {
  const gemmaAktiv: PoolModellKurz = { ...GEMMA, zustand: "aktiv", giB: { belegt: 7.5, plan: 24 }, live: { aktiv: 1, phase: "execute", alterAktivS: 3, wartende: 0, tempoTokS: null, tempoStueckeS: 51.9 }, laufend: { seitS: 3.1, erstesNachS: 0.4, stuecke: 150 } };
  const museGesperrt: PoolModellKurz = { ...MUSE, zustand: "gesperrt", grund: "speicherdruck", seit: ISO };
  const b = bruecke({
    modelle: [museGesperrt, gemmaAktiv],
    details: {
      [MUSE.id]: detail(museGesperrt, { wortlaut: "Zu wenig Grafikspeicher für Muse Glimmer 1.5 30B: braucht ca. 24 GiB, frei sind 3 GiB." }),
      [GEMMA.id]: detail(gemmaAktiv, { sonde: { metrics: null, health: null, usageStrom: "nein" } }),
    },
  });
  const t = tracker(b);
  await t.tickNow();
  const muse = SnapshotSchema.parse(t.snapshot("evo:muse-glimmer-1.5-30b-uncensored"));
  assert.equal(muse.pool?.zustand, "gesperrt");
  assert.equal(muse.pool?.grund, "speicherdruck");
  assert.ok(muse.hinweise.some((h) => h.startsWith("gesperrt (speicherdruck): Zu wenig Grafikspeicher")), muse.hinweise.join(" | "));
  const gemma = SnapshotSchema.parse(t.snapshot("evo:gemma-4-12b"));
  assert.equal(gemma.live?.decodeTokS, null, "ohne Token-Zähler der Engine kein tok/s");
  assert.ok(gemma.hinweise.some((h) => h === "Echtzeit aus dem Stromweg: 51,9 Stücke/s — die Engine meldet gerade keinen Token-Zähler"), gemma.hinweise.join(" | "));
  assert.ok(gemma.hinweise.some((h) => h.startsWith("usage_strom: nein")), gemma.hinweise.join(" | "));
});
