import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  InferencePoolModellDetail,
  InferencePoolStatus,
  InferenceSnapshot,
  POOL_GRENZEN,
  POOL_GRÜNDE,
  POOL_ZUSTÄNDE,
  type PoolModell,
  type PoolModellKurz,
} from "../../src/index.ts";

/**
 * EPIC-P131 T131.4 (ADR-0184, AC-P131-6/-14): die Tafel des Pools als Vertrag. Die Liste bleibt bei
 * 12 voll belegten Modellen unter 4 KB, das Detail unter 4 KB, ein Snapshot mit Pool-Feld unter 12 KB
 * (P79, Ausstieg 5); das Feld ist optional — ältere Hubs lassen es weg, die Seite zeigt es nur, wo es da ist.
 */

const ISO = "2026-12-29T12:34:56.000Z";

function kurz(i: number, zustand: PoolModellKurz["zustand"]): PoolModellKurz {
  return {
    id: `modell-mit-langem-katalog-namen-${i}`,
    label: `Modell mit einem langen Label ${i}`,
    zustand,
    grund: zustand === "gesperrt" ? "speicherdruck" : null,
    seit: ISO,
    letzt: ISO,
    giB: zustand === "verfügbar" ? null : { belegt: 21.8123456789, plan: 24 },
    kontext: 160768,
    live: zustand === "verfügbar" ? null : { aktiv: 1, phase: "execute", alterAktivS: 11.2133154, wartende: 0, tempoTokS: 52.3412, tempoStueckeS: 51.9 },
    laufend: zustand === "aktiv" ? { seitS: 12.5, erstesNachS: 1.02, stuecke: 611 } : null,
  };
}

function modell(i: number): PoolModell {
  return {
    ...kurz(i, "aktiv"),
    zaehler: { anfragen: 123456, abgeschlossen: 123450, abgelehnt: 2, fehlgeschlagen: 4, eingabeToken: 123456789, ausgabeToken: 9876543 },
    histogramm: { erstesS: { anzahl: 123450, summeS: 257213.021 }, dauerS: { anzahl: 123450, summeS: 412887.703 } },
    kv: { residentToken: 52608, kapazitaetToken: 65536 },
    sonde: { metrics: { status: 200, form: "prometheus" }, health: { status: 200, form: "json" }, usageStrom: "ja" },
    wortlaut: "Start fehlgeschlagen für Muse Glimmer 1.5 30B: RESOURCE_EXHAUSTED",
    antworten: Array.from({ length: 12 }, (_, k) => ({ id: `antwort-${i}-${k}-mit-langer-id`, at: ISO, dauerS: 12.3456789, erstesNachS: 1.0123456, stuecke: 611, eingabeToken: 122035, ausgabeToken: 6996, finish: "stop" })),
  };
}

describe("Vertrag Pool (EPIC-P131 T131.4)", () => {
  it("Liste: 12 voll belegte Modelle bleiben unter 6 KB (gemessen 4,9 KB) und tragen nur IDs, Labels und Zahlen", () => {
    const liste = InferencePoolStatus.parse({ erzeugt: ISO, alterS: 0, modelle: Array.from({ length: 12 }, (_, i) => kurz(i, "aktiv")) });
    const bytes = JSON.stringify(liste).length;
    assert.ok(bytes < POOL_GRENZEN.listeBytes, `Liste gemessen: ${bytes} Byte, Grenze ${POOL_GRENZEN.listeBytes}`);
    const text = JSON.stringify(liste);
    for (const verbot of ["/srv/", "dir", "pid", "127.0.0.1", "1834", "ancientvoid-local", "authorization"]) assert.ok(!text.includes(verbot), `kein ${verbot} in der Liste`);
    assert.deepEqual(Object.keys(liste.modelle[0]!).sort(), ["giB", "grund", "id", "kontext", "label", "laufend", "letzt", "live", "seit", "zustand"], "kein Feld außer dem Vertrag");
  });

  it("Detail: ein Modell mit 12 Antworten bleibt unter 4 KB", () => {
    const detail = InferencePoolModellDetail.parse({ erzeugt: ISO, alterS: 0, modell: modell(1) });
    const bytes = JSON.stringify(detail).length;
    assert.ok(bytes < POOL_GRENZEN.detailBytes, `Detail gemessen: ${bytes} Byte`);
    assert.equal(detail.modell.antworten.length, POOL_GRENZEN.antworten);
  });

  it("Leere Liste, fehlendes Pool-Feld und alte Antwort ohne Feld sind gültig (ältere Hubs, nichts geladen)", () => {
    assert.deepEqual(InferencePoolStatus.parse({ erzeugt: ISO, alterS: null, modelle: [] }).modelle, []);
    const engine = { model: null, version: null, context: null, kvTokens: null, kvResident: null, expertCacheMib: null, maxContext: null, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null, batchSlots: null, drafting: null, spec: null, pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null };
    const alt = { id: "s1", kind: "strata", label: "Strata", url: null, status: { ok: true }, sampledAt: ISO, fensterH: 24, engine, features: { perRequest: false, hardware: false, history: false, totals: false }, live: null, totals: null, cache: null, hardware: null, history: { decodeTokS: [], prefillTokS: [], ramUsedBytes: [] }, perf: null, requests: [], hinweise: [] };
    assert.equal(InferenceSnapshot.safeParse(alt).success, true, "Snapshot ohne pool bleibt gültig");
    const neu = InferenceSnapshot.parse({ ...alt, kind: "pool", pool: { zustand: "lädt", grund: null, seit: ISO, belegtGiB: null, planGiB: 24 } });
    assert.equal(neu.pool?.zustand, "lädt");
  });

  it("Snapshot mit Pool-Feld und 12 Antworten bleibt unter 12 KB (P79, Ausstieg 5)", () => {
    const requests = Array.from({ length: 12 }, (_, k) => ({ id: `r-${k}`, at: ISO, prompt: 122035, reused: null, read: null, output: 6996, prefillTokS: null, decodeTokS: 52.3, ttftS: 1.02, finish: "stop" }));
    const snap = InferenceSnapshot.parse({
      id: "evo:muse-glimmer-1.5-30b-uncensored", kind: "pool", label: "Muse Glimmer 1.5 30B", url: null, status: { ok: true }, sampledAt: ISO, fensterH: 24,
      engine: { model: "meta-models/Muse-Glimmer-1.5-30B", version: "0.3.0", context: 65536, kvTokens: 52608, kvResident: null, expertCacheMib: null, maxContext: 65536, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null, batchSlots: 1, drafting: null, spec: null, pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null },
      features: { perRequest: true, hardware: false, history: false, totals: true },
      live: { state: "aktiv", phase: "execute", queued: 0, decodeTokS: 52.3, prefillTokS: null, ttftS: 1.02, output: null, prompt: null, read: null, reused: null, elapsedS: 12.5, parallel: 1, waiting: 0, admitting: 1, heldTokens: null },
      totals: { requests: 34, prompt: 122035, reused: null, read: null, output: 17716, reuseShare: null, avgPrefillTokS: null, avgDecodeTokS: null, draftAcceptShare: null, expertHitRate: null, window: { seconds: 2, prompt: null, read: null, output: 104, prefillTokS: null, decodeTokS: 52 } },
      cache: { hitRate: null, tokenHitRate: null, savedTokens: null, entries: null, bytes: null, evictions: null, budgetMib: null, parked: null, restores: null, refusedTotal: null, longestWaitS: null, poolBelegung: 0.802734375 },
      hardware: null, history: { decodeTokS: Array(120).fill(52), prefillTokS: [], ramUsedBytes: [] }, perf: null, requests,
      hinweise: ["a", "b", "c", "d", "e", "f", "g", "h"],
      pool: { zustand: "aktiv", grund: null, seit: ISO, belegtGiB: 21.8, planGiB: 24 },
    });
    const bytes = JSON.stringify(snap).length;
    assert.ok(bytes < 12_288, `Snapshot gemessen: ${bytes} Byte`);
  });

  it("Zustände und Gründe sind die aus P118 §3.1 — je Modell genau einer", () => {
    assert.deepEqual([...POOL_ZUSTÄNDE], ["verfügbar", "lädt", "aktiv", "wartet", "gesperrt"]);
    assert.deepEqual([...POOL_GRÜNDE], ["ram_budget", "speicherdruck", "start_fehlgeschlagen", "abgestuerzt", "unbekannt"], "abgestuerzt seit T131.5 (AC-P131-8)");
    assert.equal(InferencePoolStatus.safeParse({ erzeugt: ISO, alterS: 0, modelle: [{ ...kurz(1, "aktiv"), zustand: "laeuft" }] }).success, false, "unbekannter Zustand ist ungültig");
  });
});
