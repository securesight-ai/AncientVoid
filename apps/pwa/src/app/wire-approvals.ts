/**
 * P112 T112.83 — Approvals-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createApprovalsFeature } from "../features/approvals/index.ts";
import { createApprovalsHttpClient } from "../features/approvals/infrastructure/api.ts";
import { clipToTtsCap, createTtsService } from "../features/approvals/infrastructure/tts.ts";
import { appHttp } from "../shared/session/http.ts";

const http = createApprovalsHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert Queue/Card/Question für Session/Nyx/Overview. */
export function wireApprovalsFeature(): ReturnType<typeof createApprovalsFeature> {
  const { ttsStatus, ttsPlayer } = createTtsService(appHttp);
  return createApprovalsFeature({
    api: http,
    tts: { ttsStatus, clipToTtsCap, ttsPlayer },
  });
}
