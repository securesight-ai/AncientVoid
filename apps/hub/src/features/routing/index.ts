/** EPIC-P102 — öffentliche Tür von routing (D4). Swarm (T102.6) und ralph (T102.8) hängen hier ein. */
import { RoutingJournal } from "./application/journal.ts";
import type { RoutingJournalIo } from "./application/ports.ts";
import { createNodeRoutingJournalIo } from "./infrastructure/node-io.ts";

export function defaultRoutingJournalIo(): RoutingJournalIo {
  return createNodeRoutingJournalIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface RoutingFeatureDeps {
  dataDir: string;
  /** Datei-/Crypto-I/O — infrastructure liefert `createNodeRoutingJournalIo()`. */
  io: RoutingJournalIo;
}

/** D4: genau ein Parameter. */
export function createRoutingFeature(deps: RoutingFeatureDeps): RoutingJournal {
  return new RoutingJournal(deps.dataDir, deps.io);
}

export type { RoutingJournal, RoutingJournalIo };
