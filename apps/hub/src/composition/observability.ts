/** Composition: verdrahtet observability (T106.9). */
import { createObservabilityFeature, type ObservabilityApi } from "../features/observability/index.ts";
import { memoryCheck, watchMemory } from "../features/observability/infrastructure/memory.ts";

export function wireObservability(): ObservabilityApi {
  return createObservabilityFeature({ memory: memoryCheck, watchMemory });
}

/** Logger-Form des Heap-Wächters (BUG-0074/0075). */
interface MemoryWatchLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

/**
 * BUG-0074/0075: der Hub starb an Heap-OOM ohne Vorwarnung. Die Stufenwechsel
 * stehen im Log (und über `observability` in /api/health); die Formulierung
 * gehört in die Composition, nicht in `legacy.ts` — dort friert der Wächter
 * die Länge ein.
 */
export function wireMemoryWatch(logger: MemoryWatchLogger): void {
  wireObservability().watchMemory((check, previous) => {
    const message = `hub heap ${previous} → ${check.level}`;
    const fields = { heapUsedMb: check.heapUsedMb, heapLimitMb: check.heapLimitMb, rssMb: check.rssMb };
    if (check.level === "critical") logger.error(message, fields);
    else if (check.level === "warn") logger.warn(message, fields);
    else logger.info(message, fields);
  });
}
