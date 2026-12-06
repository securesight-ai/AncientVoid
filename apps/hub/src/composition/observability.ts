/** Composition: verdrahtet observability (T106.9). */
import { createObservabilityFeature, type ObservabilityApi } from "../features/observability/index.ts";
import { memoryCheck, watchMemory } from "../features/observability/infrastructure/memory.ts";

export function wireObservability(): ObservabilityApi {
  return createObservabilityFeature({ memory: memoryCheck, watchMemory });
}
