/**
 * P112 T112.89 — Such-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createSearchFeature } from "../features/search/index.ts";
import { createSearchHttpClient } from "../features/search/infrastructure/api.ts";
import { sessionHash } from "./route.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createSearchHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert SearchPane. */
export function wireSearchFeature(): ReturnType<typeof createSearchFeature> {
  return createSearchFeature({ api: http, shell: { sessionHash } });
}
