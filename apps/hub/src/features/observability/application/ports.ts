import type { HubHealthSessions, HubMemoryCheck } from "@ancientvoid/contracts";

interface HealthStore {
  probe(): Promise<void>;
}

/** Die Heap-Sicht (Kehrseite von infrastructure/memory.ts — `node:v8` lebt dort, nicht hier). */
export interface MemoryProbePort {
  (): HubMemoryCheck;
}

export interface WatchMemoryPort {
  (onChange: (check: HubMemoryCheck, previous: HubMemoryCheck["level"]) => void, opts?: { intervalMs?: number; sample?: () => HubMemoryCheck }): () => void;
}

interface SessionsProbePort {
  list(): unknown[];
  sessionCounts(): HubHealthSessions;
}

interface AdapterProbePort {
  list(): Array<{ id: string; module: string; adapter: { version: string }; capabilities: unknown }>;
}

export interface HealthDeps {
  startedAt: number;
  sessions: SessionsProbePort;
  registry: AdapterProbePort;
  store?: HealthStore;
  /** Injiziert von der Composition; ohne sie meldet der Check `ok` ohne Zahlen. */
  memory?: MemoryProbePort;
}
