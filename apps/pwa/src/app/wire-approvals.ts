/**
 * P112 T112.83 — Approvals-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createApprovalsFeature } from "../features/approvals/index.ts";
import { createApprovalsHttpClient } from "../features/approvals/infrastructure/api.ts";
import { clipToTtsCap, ttsPlayer, ttsStatus } from "../features/approvals/infrastructure/tts.ts";

const http = createApprovalsHttpClient();

/** Einmal aus wirePwaFrame; liefert Queue/Card/Question für Session/Nyx/Overview. */
export function wireApprovalsFeature(): ReturnType<typeof createApprovalsFeature> {
  return createApprovalsFeature({
    api: http,
    tts: { ttsStatus, clipToTtsCap, ttsPlayer },
  });
}
