/**
 * P112 T112.93 — Entwürfe-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createMockupsFeature } from "../features/mockups/index.ts";
import { createMockupsHttpClient } from "../features/mockups/infrastructure/api.ts";
import { createMockupsDevice } from "../features/mockups/infrastructure/device.ts";
import { copyTextIntoSystem } from "./clipboard-copy.ts";
// Der Steuerweg (Geheimnis-Halt, Client-Kennung) bleibt der der App — app/api.ts (T112.104, vormals session-deps).
import { hostApi } from "./api.ts";
import { appHttp } from "../shared/session/http.ts";

/** Einmal aus wirePwaFrame. */
export function wireMockupsFeature(): ReturnType<typeof createMockupsFeature> {
  return createMockupsFeature({
    api: createMockupsHttpClient(appHttp),
    device: createMockupsDevice(copyTextIntoSystem),
    sendPrompt: (sessionId, text) => hostApi(null).steer(sessionId, { kind: "prompt", text }, crypto.randomUUID()),
  });
}
