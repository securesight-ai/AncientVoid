/**
 * EPIC-P112 T112.23 — Composition verdrahtet die Search-Tür (D4).
 */
import {
  createSearchFeature,
  defaultSearchIo,
  type HelperModel,
  type SearchDb,
  type SearchFeature,
  type SearchIo,
} from "../features/search/index.ts";

export interface SearchWiring {
  db: SearchDb;
  dataDir: string;
  /** Tests können den Port überschreiben; Production: defaultSearchIo(). */
  io?: SearchIo;
  /** `assistant.model`; ohne eines sucht der Chat nur nach Wörtern (ADR-0191). */
  helperModel: HelperModel | null;
}

function wireSearch(wiring: SearchWiring): SearchFeature {
  return createSearchFeature({
    db: wiring.db,
    dataDir: wiring.dataDir,
    io: wiring.io ?? defaultSearchIo(),
    helperModel: wiring.helperModel,
  });
}

type SearchLog = { info(message: string): void; warn(message: string, fields?: Record<string, unknown>): void };

/**
 * Suche (Nachschärfe 2026-11-22): Volltext über die Sessiontexte. Der Index ist ableitbar (K7: er folgt
 * dem JSONL-Schwanz über `byte_offset` pro Session). Das Intervall hält ihn warm, damit eine Suche nie auf
 * den ersten Nachlauf warten muss; `unref()` hält den Prozess beim Testen und beim Shutdown nicht offen.
 */
export function wireTranscriptSearch(wiring: SearchWiring & { logger: SearchLog }): SearchFeature & { stop(): void } {
  const { logger } = wiring;
  const { index, conversations } = wireSearch(wiring);
  const fail = (what: string) => (err: unknown) => logger.warn(`search: ${what} fehlgeschlagen`, { err: err instanceof Error ? err.message : String(err) });
  const refresh = setInterval(() => void index.refresh().catch(fail("transcript-Nachlauf")), 5_000);
  refresh.unref();
  void index
    .refresh()
    .then((r) => logger.info(`search: Sessiontext-Index ${r.lines} Zeilen (${index.engine()})`))
    .catch(fail("Erstindex"));
  return { index, conversations, stop: () => clearInterval(refresh) };
}
