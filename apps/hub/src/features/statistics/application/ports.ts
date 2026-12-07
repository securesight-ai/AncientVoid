/**
 * Nahte des statistics-Features (EPIC-P106 T106.27). Die Composition liefert sie.
 */

import type { NormalizedEvent, SessionRecord, Swarm } from "@ancientvoid/contracts";

interface StatsStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff - die Composition hinterlegt `HubDatabase` dahinter. */
export interface StatsDb {
  prepare(sql: string): StatsStatement;
  exec(sql: string): unknown;
}

/** Die Sessions, deren Journal der Rollup liest. */
export interface StatsSessions {
  list(): SessionRecord[];
  tail(sessionId: string, afterSeq: number, limit: number): Promise<NormalizedEvent[]>;
}

/** Die Swarm-Liste hinter den Task-Statistiken. */
export interface StatsSwarmStore {
  list(): Swarm[];
}
