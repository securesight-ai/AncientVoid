import { SessionTextIndex } from "../features/search/application/session-text-index.ts";
import type { SearchDb } from "../features/search/application/ports.ts";

// EPIC-P106 T106.31 (Regel 4): die Bindung des Search-Features liegt in der Kompositionswurzel;
// die Hafen-Form (ADR-0146 Regel 7) reicht die echte Datenbank durch dieselbe Form ins Feature.

export interface SearchWiring {
  db: SearchDb;
  dataDir: string;
}

function wireSearch(wiring: SearchWiring): SessionTextIndex {
  return new SessionTextIndex(wiring.db, wiring.dataDir);
}

type SearchLog = { info(message: string): void; warn(message: string, fields?: Record<string, unknown>): void };

/**
 * Suche (Nachschärfe 2026-11-22): Volltext über die Sessiontexte. Der Index ist ableitbar (K7: er folgt
 * dem JSONL-Schwanz über `byte_offset` pro Session). Das Intervall hält ihn warm, damit eine Suche nie auf
 * den ersten Nachlauf warten muss; `unref()` hält den Prozess beim Testen und beim Shutdown nicht offen.
 */
export function wireTranscriptSearch(wiring: SearchWiring & { logger: SearchLog }): { index: SessionTextIndex; stop(): void } {
  const { logger } = wiring;
  const index = wireSearch(wiring);
  const fail = (what: string) => (err: unknown) => logger.warn(`search: ${what} fehlgeschlagen`, { err: err instanceof Error ? err.message : String(err) });
  const refresh = setInterval(() => void index.refresh().catch(fail("transcript-Nachlauf")), 5_000);
  refresh.unref();
  void index
    .refresh()
    .then((r) => logger.info(`search: Sessiontext-Index ${r.lines} Zeilen (${index.engine()})`))
    .catch(fail("Erstindex"));
  return { index, stop: () => clearInterval(refresh) };
}
