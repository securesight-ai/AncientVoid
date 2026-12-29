import { bewerte, type InferenceCache, type InferenceHardware, type InferenceLive, type InferencePoolFeld, type PoolModell, type SondeRoh } from "@ancientvoid/contracts";
import { type EngineReading, type RequestRecord } from "./engine.ts";

/**
 * EPIC-P131 T131.7 (ADR-0184 §6, Stufenleiter): ein Detail der Tafel wird zur Normalform. Ein Adapter,
 * zwei Stufen: Zähler, Live-Zustand und Verteilungen kommen aus der Engine (`/metrics`, vom Pool
 * durchgereicht), die exakten Werte je Antwort aus dem Stromweg (`antworten`). Fehlt eine Stufe, bleibt
 * `null` (ADR-0023) — „Stücke/s“ steht nur im Hinweis, nie im Feld `decodeTokS` (AC-P131-21).
 */

/** Die vorige Lesung eines Modells — die Fenster-Rate ist das Delta der Engine zwischen zwei Lesungen. */
export interface LoomBuch {
  at: number;
  ausgabe: number | null;
  eingabe: number | null;
}

export interface LoomStand {
  modell: PoolModell;
  /** Alter der Tafel beim Ausliefern (Sekunden); die Brücke setzt es, der Pool meldet 0. */
  alterS: number | null;
  prev: LoomBuch | null;
  nowMs: number;
  /** Bisherige Echtzeit-Raten je Lesung (höchstens 120) — der Verlauf der Seite. */
  verlauf: readonly number[];
}

const EMPTY_CACHE: InferenceCache = {
  hitRate: null, tokenHitRate: null, savedTokens: null, entries: null, bytes: null, evictions: null,
  budgetMib: null, parked: null, restores: null, refusedTotal: null, longestWaitS: null, poolBelegung: null,
};
const runde = (v: number, n = 1): number => Math.round(v * 10 ** n) / 10 ** n;
/** Zahlen in Hinweisen deutsch, wie die Seite sie zeigt („12,5 s“, nicht „12.5 s“). */
const de = (v: number, n = 1): string => v.toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });
const HINWEIS_LIMIT = 8;

/** Die Rohform der Sonde aus dem Detail — Form und Status, nie eine Rohantwort. */
function sondeRoh(m: PoolModell): SondeRoh[] {
  const roh: SondeRoh[] = [];
  const eintrag = (frage: SondeRoh["frage"], s: { status: number | null; form: "prometheus" | "json" | "text" | "leer" | "fehlt" } | null, detail: string | null = null): SondeRoh =>
    ({ frage, status: s?.status ?? null, bytes: null, form: s?.form ?? "fehlt", felder: [], detail });
  roh.push(eintrag("metrics", m.sonde.metrics));
  roh.push(eintrag("health", m.sonde.health));
  roh.push(eintrag("cache", null));
  // Im Katalog ohne Prozess ist nicht „nicht erreichbar“ — die Tafel weiß es besser als ein Abruf.
  roh.push(eintrag("models", m.zustand === "verfügbar" ? null : { status: 200, form: "json" }, m.zustand === "verfügbar" ? "nicht geladen — im Katalog, kein Prozess" : `Modelle: ${m.label}`));
  // `usage_strom` beantwortet der Pool beim Bereitwerden; der Hinweis steht unten in den Worten der Tafel.
  return roh;
}

/** Die Zeilen je Antwort aus dem Stromweg; `decodeTokS` nur mit Token-Zählern der Engine, sonst `null`. */
function antworten(m: PoolModell, prefix: string): RequestRecord[] {
  return m.antworten.map((a) => {
    const decodeS = a.erstesNachS != null ? Math.max(0, a.dauerS - a.erstesNachS) : null;
    return {
      id: `${prefix}:${a.id}`,
      source: "",
      at: a.at,
      prompt: a.eingabeToken,
      reused: null,
      read: null,
      output: a.ausgabeToken,
      prefillTokS: null,
      decodeTokS: a.ausgabeToken != null && decodeS != null && decodeS > 0 ? runde(a.ausgabeToken / decodeS) : null,
      ttftS: a.erstesNachS,
      prefillS: null,
      decodeS,
      finish: a.finish,
    };
  });
}

/** Das Feld an der Quelle: Zustand und Speicher des Pool-Modells (P118 teilt es). */
const poolFeld = (m: PoolModell): InferencePoolFeld => ({
  zustand: m.zustand,
  grund: m.grund,
  seit: m.seit,
  belegtGiB: m.giB?.belegt ?? null,
  planGiB: m.giB?.plan ?? null,
});

export function loomReading(s: LoomStand): { reading: EngineReading; buch: LoomBuch | null; pool: InferencePoolFeld } {
  const m = s.modell;
  const hinweise: string[] = [];
  if (m.zustand === "gesperrt") hinweise.push(`gesperrt (${m.grund ?? "unbekannt"}): ${m.wortlaut ?? "ohne Meldung der Engine"}`);
  else if (m.zustand === "lädt") hinweise.push(`lädt${m.seit ? ` seit ${m.seit.slice(11, 19)} UTC` : ""}`);
  else if (m.zustand === "wartet") hinweise.push("wartet auf den Exklusiv-Slot des Pools");
  if (m.laufend) hinweise.push(`Antwort läuft seit ${de(m.laufend.seitS)} s${m.laufend.erstesNachS != null ? `, erstes Stück nach ${de(m.laufend.erstesNachS, 2)} s` : ""}, ${m.laufend.stuecke} Stücke`);
  if (m.live?.tempoTokS == null && m.live?.tempoStueckeS != null)
    hinweise.push(`Echtzeit aus dem Stromweg: ${de(m.live.tempoStueckeS)} Stücke/s — die Engine meldet gerade keinen Token-Zähler`);
  if (s.alterS != null && s.alterS > 5) hinweise.push(`Tafel ${de(s.alterS)} s alt (Zwischenspeicher der Brücke)`);
  hinweise.push(
    m.sonde.usageStrom === "ja"
      ? "usage_strom: ja — die Engine meldet usage im Strom; Ausgabe je Antwort in Token"
      : m.sonde.usageStrom === "nein"
        ? "usage_strom: nein — Ausgabe je Antwort in Stücken; Tempo aus den Zählern der Engine"
        : "usage_strom: noch nicht gefragt (kein Laden seit Dienststart)",
  );
  // Die Frage `usage_strom` beantwortet die Tafel (oben, in ihren Worten) — die Zeile der allgemeinen
  // Bewertung dazu wäre doppelt und widersprüchlich („nicht gefragt — Tempo-Einheit offen“).
  const bewertet = bewerte(sondeRoh(m));
  bewertet.hinweise = bewertet.hinweise.filter((h) => !h.startsWith("usage_strom:"));

  const fenster = (() => {
    const z = m.zaehler;
    if (!z || z.ausgabeToken == null || !s.prev || s.prev.ausgabe == null) return null;
    const seconds = (s.nowMs - s.prev.at) / 1000;
    const ausgabe = z.ausgabeToken - s.prev.ausgabe;
    const eingabe = z.eingabeToken != null && s.prev.eingabe != null ? z.eingabeToken - s.prev.eingabe : null;
    if (seconds < 0.3 || ausgabe < 0 || (eingabe != null && eingabe < 0)) return null;
    return { seconds: runde(seconds, 2), prompt: eingabe, read: null, output: ausgabe, prefillTokS: null, decodeTokS: runde(ausgabe / seconds) };
  })();
  const zaehler = m.zaehler;
  const totals = zaehler
    ? {
        requests: zaehler.anfragen, prompt: zaehler.eingabeToken, reused: null, read: null, output: zaehler.ausgabeToken,
        reuseShare: null, avgPrefillTokS: null, avgDecodeTokS: null, draftAcceptShare: null, expertHitRate: null, window: fenster,
      }
    : null;
  const cache: InferenceCache | null = m.kv?.residentToken != null && m.kv.kapazitaetToken ? { ...EMPTY_CACHE, poolBelegung: runde(m.kv.residentToken / m.kv.kapazitaetToken, 3) } : null;
  const hardware: InferenceHardware | null = m.giB?.belegt != null
    ? {
        gpuName: null, gpuUtil: null, gpuTempC: null, vramUsedBytes: Math.round(m.giB.belegt * 2 ** 30), vramTotalBytes: null, powerW: null, powerLimitW: null,
        pcieGen: null, pcieWidth: null, ramUsedBytes: null, ramTotalBytes: null, cpuName: null, cpuCores: null, cpuUtil: null, diskReadMbS: null, diskWriteMbS: null,
        pcieGenMax: null, pcieWidthMax: null, pcieOwnGen: null, pciePath: null,
      }
    : null;
  const live: InferenceLive | null = m.live || m.laufend || m.zustand !== "verfügbar"
    ? {
        state: m.zustand, phase: m.live?.phase ?? null, queued: m.live?.wartende ?? null,
        decodeTokS: m.live?.tempoTokS ?? null, prefillTokS: null,
        ttftS: m.antworten.at(-1)?.erstesNachS ?? null, output: null, prompt: null, read: null, reused: null,
        elapsedS: m.laufend?.seitS ?? null, parallel: m.live?.aktiv ?? null, waiting: m.live?.wartende ?? null, admitting: null, heldTokens: null,
      }
    : null;
  const reading: EngineReading = {
    engine: {
      model: m.label, version: null, context: m.kontext, kvTokens: m.kv?.residentToken ?? null, kvResident: null, expertCacheMib: null,
      maxContext: m.kontext, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null, batchSlots: null, drafting: null,
      spec: null, pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null,
    },
    features: {
      perRequest: m.antworten.length > 0, // der Stromweg liefert die Zeile je Antwort — auch ohne Zähler der Engine
      hardware: hardware != null,
      history: true,
      totals: totals != null,
    },
    live,
    totals,
    cache,
    hardware,
    history: { decodeTokS: [...s.verlauf].slice(-120), prefillTokS: [], ramUsedBytes: [] },
    requests: antworten(m, m.id),
    hints: [...new Set([...hinweise, ...bewertet.hinweise])].slice(0, HINWEIS_LIMIT),
  };
  const buch: LoomBuch | null = m.zaehler ? { at: s.nowMs, ausgabe: m.zaehler.ausgabeToken, eingabe: m.zaehler.eingabeToken } : null;
  return { reading, buch, pool: poolFeld(m) };
}
