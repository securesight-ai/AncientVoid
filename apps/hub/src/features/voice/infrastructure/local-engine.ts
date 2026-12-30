import { totalmem } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createSttEngine, type SttEngine } from "../application/engine.ts";
import { ENGINE_CATALOG } from "../domain/engine-catalog.ts";
import { createEngineFiles } from "./engine-files.ts";
import { createEngineProcess } from "./engine-process.ts";
import { createNodeTimers } from "./node-io.ts";

/** Die eigene Spracherkennung mit echter Platte, echtem Netz und echtem Prozess (ADR-0195). `dir` gehört ihr allein. */
export function createLocalSttEngine(input: { dir: string; log(message: string, fields?: Record<string, unknown>): void }): SttEngine {
  return createSttEngine({
    catalog: ENGINE_CATALOG,
    machine: { platform: process.platform, arch: process.arch, memoryBytes: totalmem() },
    files: createEngineFiles({ dir: input.dir, fetch: (url, init) => fetch(url, init), wait: (ms, signal) => delay(ms, undefined, { signal }) }),
    process: createEngineProcess(input),
    timers: createNodeTimers(),
    nowMs: Date.now,
    log: input.log,
  });
}
