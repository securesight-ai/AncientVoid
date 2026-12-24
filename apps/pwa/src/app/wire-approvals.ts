/**
 * P112 T112.83 — Approvals-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createApprovalsFeature } from "../features/approvals/index.ts";
import { createApprovalsHttpClient } from "../features/approvals/infrastructure/api.ts";
import { clipToTtsCap, createTtsService } from "../features/approvals/infrastructure/tts.ts";
import { appHttp } from "../shared/session/http.ts";
import { refreshHub } from "./hub-poll.ts";
import { getHubStatus, subscribeHubStatus } from "./shell/hub-status.ts";

// Entschieden: Karten und Zähler der Shell ziehen sofort nach, statt bis zum nächsten Takt „Erlauben“ anzubieten.
const http = createApprovalsHttpClient(appHttp, () => refreshHub());

/** Unveränderte Listen behalten im Hub-Stand ihre Identität — ein Vergleich genügt. */
function onPendingChange(fn: () => void): () => void {
  let known = getHubStatus().approvals;
  return subscribeHubStatus(() => {
    const next = getHubStatus().approvals;
    if (next === known) return;
    known = next;
    fn();
  });
}

/** Einmal aus wirePwaFrame; liefert Queue/Card/Question für Session/Nyx/Overview. */
export function wireApprovalsFeature(): ReturnType<typeof createApprovalsFeature> {
  const { ttsStatus, ttsPlayer } = createTtsService(appHttp);
  return createApprovalsFeature({
    api: http,
    tts: { ttsStatus, clipToTtsCap, ttsPlayer },
    onPendingChange,
  });
}
