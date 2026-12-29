import type { InferenceApi, InferenceSnapshot, InferenceSourceEntry, InferenceSourceList } from "@ancientvoid/contracts";
import { type EngineReading, type RequestRecord } from "../domain/engine.ts";
import { type AdapterHolen, adapterPruefen, type AdapterRegistry, type Quelle, type QuelleTeil, registryMit } from "./adapters.ts";
import { createEngineModelle } from "./engine-modelle.ts";
import { createRequestStore, type RequestStore } from "./store.ts";
import { perfOf } from "../domain/perf.ts";
import { DienstAntwortFehler, dienstSatz, dienstZustand, hostOf } from "../domain/modell-dienst.ts";

/**
 * EPIC-P79 T79.2: Tracker — pollt die konfigurierten Engines, hält den
 * Momentzustand und baut daraus die Snapshot-Antwort. Perzentile kommen aus der
 * eigenen Historie (`store.ts`), nicht aus den Engine-Gegenwerten.
 *
 * K5: die Antwort ist gekappt (12 Requests, 120 Verlaufs-Punkte, 8 Hinweise);
 * K9: eine erreichbarkeitshalber fehlgeschlagene Engine bleibt als Fehlerzustand
 * sichtbar, statt aus der Liste zu verschwinden.
 * EPIC-P112 T112.38: HTTP über `httpGet` (nicht `fetch`, N6).
 * EPIC-P131 T131.2 (ADR-0184): der Tracker kennt nur Adapter (`adapters.ts`) und
 * verzweigt auf keine Engine-Art; eine unbekannte Art scheitert beim Start.
 */

export interface InferenceTrackerDeps {
  /** HTTP — Name absichtlich nicht `fetch` (N6). */
  httpGet(url: string, init?: { headers?: Record<string, string> }): Promise<{ status: number; ok: boolean; text(): Promise<string> }>;
  readFile(path: string): Promise<string | null>;
  appendFile(path: string, data: string): Promise<void>;
  now(): Date;
  logger: { info(m: string): void; warn(m: string): void; error(m: string): void };
}

export interface InferenceEngineConfig {
  id?: string;
  kind: string;
  url: string;
  label?: string;
  /** Datei mit dem Bearer-Schlüssel — nie der Schlüssel selbst (ADR-0011). */
  apiKeyFile?: string;
}

export interface InferenceTrackerOptions {
  intervalSec?: number;
  windowHours?: number;
  minReadPrefill?: number;
  storeFile?: string;
  timeoutMs?: number;
  /** ADR-0184: weitere Adapter je Art, über die Standard-Registry gelegt (Tests, Projekte). */
  adapter?: AdapterRegistry;
}

export type InferenceTracker = Pick<InferenceApi, "sources" | "snapshot" | "start" | "stop" | "tickNow" | "faehigkeiten">;

const HISTORY_LIMIT = 120;
const REQUEST_LIMIT = 12;
const HINWEIS_LIMIT = 8;
/** BUG-0436: Erinnerung an einen Ausfall im Journal alle fünf Minuten (bei 2 s Takt), nicht je Abruf. */
const ERINNERUNG_TAKTE = 150;

export function createInferenceTracker(
  deps: InferenceTrackerDeps,
  engines: InferenceEngineConfig[],
  opts: InferenceTrackerOptions = {},
): InferenceTracker {
  const intervalSec = opts.intervalSec ?? 2;
  const windowHours = opts.windowHours ?? 72;
  const minReadPrefill = opts.minReadPrefill ?? 4_000;
  const timeoutMs = opts.timeoutMs ?? 4_000;
  // ADR-0184: jede konfigurierte Art braucht einen Adapter — vorher, nicht beim ersten Abruf.
  const registry = registryMit(opts.adapter);
  adapterPruefen(registry, engines);
  const store: RequestStore = createRequestStore(
    { readFile: deps.readFile, appendFile: deps.appendFile, now: deps.now },
    opts.storeFile ?? "inference-requests.jsonl",
    { maxAgeH: windowHours },
  );
  const modelle = createEngineModelle({
    engines: engines.map((e, i) => ({ id: e.id ?? `${e.kind}-${i + 1}`, url: e.url, apiKeyFile: e.apiKeyFile ?? "" })),
    httpGet: (url, init) => deps.httpGet(url, init),
    readFile: (path) => deps.readFile(path),
    now: () => deps.now().getTime(),
  });
  const quellen: Quelle[] = engines.map((e, i) => ({
    id: e.id ?? `${e.kind}-${i + 1}`,
    kind: e.kind,
    label: e.label ?? `${e.kind} ${new URL(e.url).host}`,
    url: e.url,
    ...(e.apiKeyFile ? { apiKeyFile: e.apiKeyFile } : {}),
    book: null,
    reading: null,
    sampledAt: null,
    status: { ok: true },
    fehlerSeit: 0,
  }));
  let timer: ReturnType<typeof setInterval> | null = null;

  async function hole(q: Quelle): Promise<EngineReading> {
    // Schlüssel nur als Dateireferenz, einmal je Abruf gelesen (ADR-0011).
    let auth: Record<string, string> = {};
    if (q.apiKeyFile) {
      const key = (await deps.readFile(q.apiKeyFile))?.trim();
      if (!key) throw new Error(`Schlüsseldatei ${q.apiKeyFile} ist leer oder fehlt`);
      auth = { authorization: `Bearer ${key}` };
    }
    const hol: AdapterHolen = async (url, accept, extra) => {
      // Frist ablaufen lassen, damit eine hängende Engine den Poll-Takt nicht legt.
      const frist = new Promise<never>((_, verwerf) => {
        setTimeout(() => verwerf(new Error(`${url}: keine Antwort in ${timeoutMs} ms`)), timeoutMs).unref?.();
      });
      const res = await Promise.race([deps.httpGet(url, { headers: { accept, ...auth, ...(extra ?? {}) } }), frist]);
      if (!res.ok) throw new DienstAntwortFehler(res.status);
      return res.text();
    };
    return registry[q.kind]!.lese(q, hol, { now: deps.now });
  }

  /** EPIC-P131: ein Verbund (Adapter mit `aufloesen`) wird je Takt zu einer Tochterquelle je Modell. */
  async function aufloesen(q: Quelle): Promise<void> {
    const adapter = registry[q.kind]!;
    if (!adapter.aufloesen) throw new Error(`Adapter ${adapter.art} löst keine Verbunde auf`);
    const auth: Record<string, string> = {};
    const hol: AdapterHolen = async (url, accept, extra) => {
      const res = await deps.httpGet(url, { headers: { accept, ...auth, ...(extra ?? {}) } });
      if (!res.ok) throw new DienstAntwortFehler(res.status);
      return res.text();
    };
    const teile: QuelleTeil[] = await adapter.aufloesen(q, hol, { now: deps.now });
    q.istEltern = true;
    const gesehen = new Set<string>();
    for (const teil of teile) {
      gesehen.add(teil.id);
      const id = `${q.id}:${teil.id}`;
      const vorhanden = quellen.find((x) => x.id === id);
      const stueck = { eltern: q.id, id: teil.id, ...(teil.kurz ? { kurz: teil.kurz } : {}) };
      const kind: Quelle = vorhanden ?? {
        id, kind: q.kind, label: teil.label, url: q.url, book: null, reading: null, sampledAt: null,
        status: { ok: true }, fehlerSeit: 0, teil: stueck,
      };
      if (!vorhanden) quellen.push(kind);
      kind.teil = stueck;
      kind.label = teil.label;
      if (teil.kurz) kind.pool = { zustand: teil.kurz.zustand, grund: teil.kurz.grund, seit: teil.kurz.seit, belegtGiB: teil.kurz.giB?.belegt ?? null, planGiB: teil.kurz.giB?.plan ?? null };
    }
    // Ein Modell, das der Katalog nicht mehr führt, bleibt sichtbar — mit dem Grund statt still (K9).
    for (const kind of quellen)
      if (kind.teil?.eltern === q.id && !gesehen.has(kind.teil.id))
        kind.status = { ok: false, error: `Modell „${kind.teil.id}“ führt der Katalog auf dem Evo nicht mehr — die Historie bleibt bis zum Ablauf des Fensters` };
  }

  return {
    start() {
      if (timer) return;
      void store.load().then(({ geladen, verworfen }) => {
        deps.logger.info(`inference: ${geladen} Requests rekonstruiert${verworfen ? `, ${verworfen} außerhalb des Fensters verworfen` : ""}`);
      });
      timer = setInterval(() => void this.tickNow(), intervalSec * 1000);
      void this.tickNow();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    async tickNow() {
      for (const q of quellen) {
        // Eltern ist, wessen Adapter Verbunde auflöst — vom ersten Takt an, nicht erst nach dem ersten Erfolg.
        if (!q.teil && registry[q.kind]?.aufloesen) {
          // Der Elterneintrag trägt keine Werte; sein Ausfall ist der aller Töchter (AC-P131-11).
          try {
            await aufloesen(q);
            q.sampledAt = deps.now().toISOString();
            if (q.fehlerSeit > 0) deps.logger.info(`inference: ${q.id} — wieder erreichbar`);
            q.status = { ok: true };
            q.fehlerSeit = 0;
          } catch (err) {
            const zustand = dienstZustand(err);
            const folge = "Messwerte sind gerade nicht verfügbar";
            const grund = err instanceof Error ? err.message : String(err);
            q.status = {
              ok: false,
              error: zustand ? dienstSatz("Modell-Dienst", q.label, hostOf(q.url), zustand, folge) : `Modell-Dienst „${q.label}“ auf ${hostOf(q.url)}: ${grund} — ${folge}`,
            };
            q.fehlerSeit += 1;
            if (q.fehlerSeit === 1 || q.fehlerSeit % ERINNERUNG_TAKTE === 0) deps.logger.warn(`inference: ${q.id} — ${q.status.error}`);
            for (const kind of quellen) if (kind.teil?.eltern === q.id) kind.status = q.status;
          }
          continue;
        }
        if (q.status && !q.status.ok && q.teil && !((quellen.find((x) => x.id === q.teil!.eltern)?.status ?? { ok: true }).ok)) continue;
        try {
          const reading = await hole(q);
          q.reading = reading;
          q.sampledAt = deps.now().toISOString();
          q.status = { ok: true };
          if (q.fehlerSeit > 0) deps.logger.info(`inference: ${q.id} — wieder erreichbar`);
          q.fehlerSeit = 0;
          if (reading.features.perRequest && reading.requests.length) {
            // Quellename an jeder Zeile: Perzentile und Protokoll bleiben pro Engine.
            await store.add(reading.requests.map((r) => ({ ...r, source: q.id })));
          }
        } catch (err) {
          // BUG-0436: ein Satz statt „fetch failed“ — und eine Warnung zum Zustandswechsel (dann alle
          // fünf Minuten eine Erinnerung) statt eine je Abruf; die Liste führt den Satz jederzeit.
          const zustand = dienstZustand(err);
          const folge = "Messwerte sind gerade nicht verfügbar";
          const grund = err instanceof Error ? err.message : String(err);
          q.status = {
            ok: false,
            error: zustand ? dienstSatz("Modell-Dienst", q.label, hostOf(q.url), zustand, folge) : `Modell-Dienst „${q.label}“ auf ${hostOf(q.url)}: ${grund} — ${folge}`,
          };
          q.fehlerSeit += 1;
          if (q.fehlerSeit === 1 || q.fehlerSeit % ERINNERUNG_TAKTE === 0) deps.logger.warn(`inference: ${q.id} — ${q.status.error}`);
        }
      }
    },
    faehigkeiten: () => modelle.ansicht(),
    sources(): InferenceSourceList {
      // Ein Elterneintrag erscheint nur, solange er keine Töchter hat — sonst wäre die Brücke unsichtbar, wenn sie fehlt.
      const sichtbar = quellen.filter((q) => q.teil || !registry[q.kind]?.aufloesen || !quellen.some((k) => k.teil?.eltern === q.id));
      const quellenListe: InferenceSourceEntry[] = sichtbar.slice(0, 16).map((q) => ({
        id: q.id,
        kind: q.kind,
        label: q.label,
        url: q.url,
        status: q.status,
        ...(q.pool ? { pool: q.pool } : {}),
        lastSampleAt: q.sampledAt,
        features: q.reading?.features ?? { perRequest: false, hardware: false, history: false, totals: false },
        kurz: {
          decodeTokS: q.reading?.live?.decodeTokS ?? q.reading?.totals?.window?.decodeTokS ?? null,
          prefillTokS: q.reading?.live?.prefillTokS ?? q.reading?.totals?.window?.prefillTokS ?? null,
        },
      }));
      return { generatedAt: deps.now().toISOString(), fensterH: windowHours, schwelleGelesen: minReadPrefill, quellen: quellenListe };
    },
    snapshot(id: string, fensterH = windowHours): InferenceSnapshot | null {
      const q = quellen.find((x) => x.id === id);
      if (!q || (!q.teil && registry[q.kind]?.aufloesen)) return null;
      const lese = q.reading;
      const imFenster = store.window(fensterH, undefined, q.id).filter((r: RequestRecord) => r.id.length > 0);
      // Einzel-Requests gelten auch, wenn nur der Store welche hat (K7: nach dem Neustart meldet die Tafel „verfügbar“).
      const perRequest = (lese?.features.perRequest ?? false) || imFenster.length > 0;
      const perf = perRequest
        ? {
            ...perfOf(
              imFenster.map((r: RequestRecord) => ({
                read: r.read,
                output: r.output,
                prefillS: r.prefillS,
                decodeS: r.decodeS,
                prefillTokS: r.prefillTokS,
                decodeTokS: r.decodeTokS,
                ttftS: r.ttftS,
              })),
              { fensterH, minReadPrefill },
            ),
            engineHinweis: null as string | null,
          }
        : null;
      if (perf && perf.asymptote && perf.asymptote.n < 3) perf.engineHinweis = "Vorbehandlung: Vorlauf/Grenzlaufrate braucht ≥ 3 große Stichproben";
      const letzten = imFenster.slice(-REQUEST_LIMIT).map((r: RequestRecord) => ({
        id: r.id,
        at: r.at,
        prompt: r.prompt,
        reused: r.reused,
        read: r.read,
        output: r.output,
        prefillTokS: r.prefillTokS,
        decodeTokS: r.decodeTokS,
        ttftS: r.ttftS,
        finish: r.finish,
      }));
      return {
        id: q.id,
        kind: q.kind,
        label: q.label,
        url: q.url,
        status: q.status,
        sampledAt: q.sampledAt,
        fensterH,
        engine:
          lese?.engine ?? {
            model: null, version: null, context: null, kvTokens: null, kvResident: null, expertCacheMib: null,
            maxContext: null, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null,
            batchSlots: null, drafting: null, spec: null,
            pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null,
          },
        features: lese?.features ?? { perRequest: false, hardware: false, history: false, totals: false },
        live: lese?.live ?? null,
        totals: lese?.totals ?? null,
        cache: lese?.cache ?? null,
        hardware: lese?.hardware ?? null,
        history: {
          decodeTokS: (lese?.history.decodeTokS ?? []).slice(-HISTORY_LIMIT),
          prefillTokS: (lese?.history.prefillTokS ?? []).slice(-HISTORY_LIMIT),
          ramUsedBytes: (lese?.history.ramUsedBytes ?? []).slice(-HISTORY_LIMIT),
        },
        perf,
        requests: letzten,
        ...(q.pool ? { pool: q.pool } : {}),
        hinweise: [...(lese?.hints ?? []), ...(perRequest ? [] : ["Verteilungen brauchen Einzel-Requests — diese Engine meldet nur Gegenwerte"])].slice(0, HINWEIS_LIMIT),
      };
    },
  };
}
