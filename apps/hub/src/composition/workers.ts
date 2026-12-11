/**
 * Composition: Worker-Runner und Adapter-Registry (aus legacy.ts gelöst, EPIC-P106 T106.67).
 * Je eine Funktion, ein Rückgabewert — kein Sammelobjekt.
 */
import { resolve } from "node:path";
import { ProcessRunner, TmuxRunner } from "@ancientvoid/workers";
import type { AdapterFactory, WorkerRunner } from "@ancientvoid/contracts";
import type { createJsonLogger } from "../shared/logging/index.ts";
import { AdapterRegistry } from "../platform/adapter-registry.ts";
import type { HubConfig } from "./config.ts";

type Log = ReturnType<typeof createJsonLogger>;

// `dummy` stand früher fest hier und erschien in jeder echten Adapterliste (Rückmeldung 2026-09-19:
// wirkt wie Testmüll neben echten Providern). Er ist ein normaler Adapter (@ancientvoid/adapter-dummy):
// wer ihn lokal zum Testen will, trägt ihn in `adapters` der hub.config.json ein.
const BUILTIN_ADAPTERS: Record<string, AdapterFactory> = {};

/** Worker-Runner nach `config.workerRunner`; fehlt tmux, fällt er auf den Prozess-Runner zurück. */
export async function wireWorkerRunner(input: { config: Pick<HubConfig, "workerRunner">; dataDir: string; logger: Log }): Promise<WorkerRunner> {
  const { config, dataDir, logger } = input;
  if (config.workerRunner === "process") return new ProcessRunner();
  const runner = new TmuxRunner(resolve(dataDir, "workers"), undefined, (level, msg, fields) => logger[level](msg, fields));
  if (await runner.isAvailable()) return runner;
  logger.warn("tmux not available — falling back to process runner (no attach, no survival across restarts)");
  return new ProcessRunner();
}

/** Adapter-Registry: eingebaute Adapter plus die Module aus der Config (eigene Provider/Endpunkte). */
export async function wireAdapterRegistry(input: { config: Pick<HubConfig, "adapters">; configPath: string; logger: Log }): Promise<AdapterRegistry> {
  const { config, configPath, logger } = input;
  const registry = new AdapterRegistry();
  for (const [id, factory] of Object.entries(BUILTIN_ADAPTERS)) registry.register(id, factory);
  if (config.adapters.length > 0) await registry.loadAll(config.adapters, configPath);
  logger.info("adapters loaded", { adapters: registry.list().map((a) => `${a.id}@${a.adapter.version}`).join(", ") || "(none)" });
  return registry;
}
