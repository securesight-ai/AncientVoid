/**
 * P112 T112.85 — Swarm-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createSwarmFeature } from "../features/swarm/index.ts";
import { sessionDisplay } from "../features/session/domain/display-state.ts";
import { createSwarmHttpClient } from "../features/swarm/infrastructure/api.ts";
import { createSwarmLocalCache } from "../features/swarm/infrastructure/swarm-cache.ts";
import { sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createSwarmHttpClient(appHttp);
const cache = createSwarmLocalCache(appHttp.token);

/** Einmal aus wirePwaFrame; liefert SwarmsPane. */
export function wireSwarmFeature(): ReturnType<typeof createSwarmFeature> {
  return createSwarmFeature({
    api: http,
    cache,
    shell: { sessionHash },
    display: sessionDisplay,
  });
}
