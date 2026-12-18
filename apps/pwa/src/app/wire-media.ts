/**
 * P112 T112.91 — Medien-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createMediaFeature } from "../features/media/index.ts";
import { appHttp } from "../shared/session/http.ts";
import { createMediaApi, createPlayerApi } from "../features/media/infrastructure/api.ts";
import { handOver } from "../features/media/infrastructure/hand-over.ts";

/** Einmal aus wirePwaFrame. */
export function wireMediaFeature(): ReturnType<typeof createMediaFeature> {
  return createMediaFeature({ media: createMediaApi(appHttp), player: createPlayerApi(appHttp), handOver });
}
