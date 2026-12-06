/** Public API of this module (ADR-0020). Other modules import only from here. */
import type { HubHealthReport, NormalizedEvent, SessionRecord, SessionSummary } from "@ancientvoid/contracts";
import type { HealthDeps, MemoryProbePort, WatchMemoryPort } from "./application/ports.ts";
import { collectHealth } from "./application/health.ts";
import { archiveRefFor, buildSessionSummary } from "./domain/digest.ts";

interface ObservabilityPorts {
  memory: MemoryProbePort;
  watchMemory: WatchMemoryPort;
}

export interface ObservabilityApi {
  collectHealth(deps: HealthDeps): Promise<HubHealthReport>;
  memoryCheck: MemoryProbePort;
  watchMemory: WatchMemoryPort;
  buildSessionSummary(record: SessionRecord, events: NormalizedEvent[]): SessionSummary;
  archiveRefFor(sessionId: string): string;
}

/** D4: genau ein Parameter. */
export function createObservabilityFeature(deps: ObservabilityPorts): ObservabilityApi {
  return {
    // Die application berührt kein node:v8 — der Speicherblick kommt durch den Port.
    collectHealth: (d) => collectHealth({ ...d, memory: d.memory ?? deps.memory }),
    memoryCheck: deps.memory,
    watchMemory: deps.watchMemory,
    buildSessionSummary,
    archiveRefFor,
  };
}
