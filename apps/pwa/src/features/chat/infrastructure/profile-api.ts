import type { ChatProfileView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatProfileClient } from "../application/ports.ts";

/**
 * Chat-Fassade WP2 — Profil vom Hub (`GET /api/chat/profile`).
 *
 * `null` heißt nur: der Hub hat geantwortet, dass es hier keinen Chat gibt (abgeschaltet,
 * 404 oder 501 von einem Hub ohne Chat). Ein Abruf, der scheitert — Netz, 401, 5xx — wirft:
 * Als „kein Chat“ festgehalten wären alle Einstiege bis zum Neuladen weg (BUG-0515).
 */
export function createChatProfileClient({ api }: Http): ChatProfileClient {
  return {
    async profile(): Promise<ChatProfileView | null> {
      try {
        const view = await api<ChatProfileView>("/api/chat/profile");
        return view && view.enabled === true ? view : null;
      } catch (err) {
        const status = (err as { status?: unknown })?.status;
        if (status === 404 || status === 501) return null;
        throw err;
      }
    },
  };
}
