/**
 * P112 T112.93 — Entwürfe-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createMockupsFeature } from "../features/mockups/index.ts";
import { createMockupsHttpClient } from "../features/mockups/infrastructure/api.ts";
import { createMockupsDevice } from "../features/mockups/infrastructure/device.ts";
// Der Steuerweg (Geheimnis-Halt, Client-Kennung) bleibt der der App — über session-deps (bestehende Baseline-Kante).
import { hostApi } from "../features/session/session-deps.ts";

/** Einmal aus wirePwaFrame. */
export function wireMockupsFeature(): ReturnType<typeof createMockupsFeature> {
  return createMockupsFeature({
    api: createMockupsHttpClient(),
    device: createMockupsDevice(),
    sendPrompt: (sessionId, text) => hostApi(null).steer(sessionId, { kind: "prompt", text }, crypto.randomUUID()),
  });
}
