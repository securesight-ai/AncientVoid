/** Public API of this module (ADR-0020). Other modules import only from here. */
export { collectHealth, type HealthDeps, type HealthStore } from "./health.ts";
export { memoryCheck, watchMemory, MEMORY_WARN_RATIO, MEMORY_CRITICAL_RATIO } from "./memory.ts";
/** T101.27: reporting (digest) → observability. */
export { buildSessionSummary, archiveRefFor } from "./domain/digest.ts";
