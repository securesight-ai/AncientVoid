/**
 * Nähte des runs-Features (EPIC-P106 T106.47). Die Composition erfüllt sie mit dem
 * Hub-Datenbankgriff; das Feature kennt weder `HubDatabase` noch `EventStore`.
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";

interface RunsStatement {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/** Der Datenbankgriff — von der Composition mit `HubDatabase` erfüllt. */
export interface RunsDb {
  prepare(sql: string): RunsStatement;
}

/** Ereignis-Ablage, aus der die fertige Auswertung eines Laufs gelesen wird. */
export interface RunsEventLog {
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
}
