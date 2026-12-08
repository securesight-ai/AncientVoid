import { SessionTextIndex } from "../features/search/application/session-text-index.ts";
import type { SearchDb } from "../features/search/application/ports.ts";

// EPIC-P106 T106.31 (Regel 4): die Bindung des Search-Features liegt in der Kompositionswurzel;
// die Hafen-Form (ADR-0146 Regel 7) reicht die echte Datenbank durch dieselbe Form ins Feature.

export interface SearchWiring {
  db: SearchDb;
  dataDir: string;
}

export function wireSearch(wiring: SearchWiring): SessionTextIndex {
  return new SessionTextIndex(wiring.db, wiring.dataDir);
}
