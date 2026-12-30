import type { PeerGetJson, PeerLike, SearchIo } from "../application/ports.ts";
import type { ProjectSearch } from "../application/api.ts";
import type { Conversations } from "../application/conversations.ts";
import type { SessionTextIndex } from "../application/session-text-index.ts";

/**
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * routes.ts reicht Felder aus dem bestehenden ctx durch.
 */
export interface SearchRouteDeps {
  deps: {
    dataDir?: string;
    search?: { transcript: SessionTextIndex; conversations?: Conversations };
    fleet?: { peers(): PeerLike[] };
  };
  /** qmd + lokale Dokumentsuche mit gebundenem I/O (T112.141). */
  projectSearch: ProjectSearch;
  peerGetJson: PeerGetJson;
  projectRoots: readonly string[];
  indexingInFlight: Map<string, Promise<void>>;
  io: SearchIo;
}
