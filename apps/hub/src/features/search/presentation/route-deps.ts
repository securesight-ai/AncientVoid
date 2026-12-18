import type { SearchIo } from "../application/ports.ts";
import type { SessionTextIndex } from "../application/session-text-index.ts";
import type { PeerGetJson, PeerLike } from "./hub-fanout.ts";

/**
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * routes.ts reicht Felder aus dem bestehenden ctx durch.
 */
export interface SearchRouteDeps {
  deps: {
    dataDir?: string;
    search?: { transcript: SessionTextIndex };
    fleet?: { peers(): PeerLike[] };
  };
  peerGetJson: PeerGetJson;
  projectRoots: readonly string[];
  indexingInFlight: Map<string, Promise<void>>;
  io: SearchIo;
}
