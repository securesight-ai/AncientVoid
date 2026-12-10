/**
 * EPIC-P106 T106.51 — Composition-Bindung für `inference` (ADR-0146): hier und nur hier landen
 * Netz, Dateien, Uhr und Konfiguration; das Feature kennt nur seine Ports.
 */
import { appendFile, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { HubConfig } from "@ancientvoid/core";
import { createInferenceFeature, type InferenceFeature, type InferenceGateView, type InferenceSettings, type InferenceSources, type InferenceTracker, type Pforte } from "../features/inference/index.ts";
import { createPforte } from "../features/inference/application/pforte.ts";
import { createInferenceTracker, type InferenceEngineConfig } from "../features/inference/application/tracker.ts";

interface InferenceLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string): void;
  error(message: string): void;
}

const expandHome = (file: string): string => resolve(file.replace(/^~(?=\/)/, homedir()));

/** BUG-0272 (ADR-0116): Pforte pro Modell-Endpoint — ohne `inference.gate` bleibt jeder Endpoint ungedeckelt. */
export function wireInferencePforte(config: HubConfig, logger: InferenceLogger): Pforte {
  return createPforte(config.inference?.gate ?? { engines: [] }, {
    onEreignis: (e) =>
      logger.info(`pforte: ${e.art}`, {
        endpoint: e.endpoint,
        inhaber: e.inhaber,
        warum: e.warum,
        grund: e.grund ?? null,
        wartetMs: e.wartetMs ?? null,
      }),
  });
}

/** EPIC-P79 (ADR-0125): Tracker für die Token-Tempo-Seite — nur mit konfigurierten Engines, gestartet. */
export function wireInferenceTracker(config: HubConfig, io: { dataDir: string; logger: InferenceLogger }): InferenceTracker | undefined {
  const inference = config.inference;
  if (!inference || inference.engines.length === 0) return undefined;
  const { logger } = io;
  const engines: InferenceEngineConfig[] = inference.engines.map((e) => ({
    ...(e.id ? { id: e.id } : {}),
    kind: e.kind,
    url: e.url,
    ...(e.label ? { label: e.label } : {}),
    ...(e.apiKeyFile ? { apiKeyFile: expandHome(e.apiKeyFile) } : {}),
  }));
  const tracker = createInferenceTracker(
    {
      fetch: (url, init) => fetch(url, init),
      readFile: async (path) => readFile(path, "utf8").catch(() => null),
      appendFile: async (path, data) => {
        await appendFile(path, data, "utf8");
      },
      now: () => new Date(),
      logger: {
        info: (m) => logger.info(`inference: ${m}`),
        warn: (m) => logger.warn(`inference: ${m}`),
        error: (m) => logger.error(`inference: ${m}`),
      },
    },
    engines,
    {
      intervalSec: inference.intervalSec,
      windowHours: inference.windowHours,
      minReadPrefill: inference.minReadPrefill,
      storeFile: resolve(io.dataDir, "inference-requests.jsonl"),
    },
  );
  tracker.start();
  logger.info(`inference: ${engines.length} Engine-Quellen (${engines.map((e) => e.kind).join(", ")})`);
  return tracker;
}

export interface InferenceWiring {
  tracker: InferenceSources | undefined;
  settings: InferenceSettings | undefined;
  pforte: InferenceGateView | undefined;
  /** Tests injizieren hier einen Attrappen-Dienst (BUG-0258). */
  fetch: typeof fetch | undefined;
}

/** Routen des Features: Fetch und Schlüsseldatei werden hier gebunden. */
export function wireInference(wiring: InferenceWiring): InferenceFeature {
  const doFetch = wiring.fetch;
  return createInferenceFeature({
    tracker: wiring.tracker ?? null,
    settings: wiring.settings ?? null,
    pforte: wiring.pforte ?? null,
    fetch: doFetch ?? ((input, init) => fetch(input, init)),
    readKey: async (file) => {
      const key = file ? (await readFile(expandHome(file), "utf8").catch(() => null))?.trim() : null;
      return key ? key : null;
    },
  });
}
