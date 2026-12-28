import type { ChatProfileView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatProfileClient } from "../application/ports.ts";

/**
 * Chat-Fassade WP2 — Profil vom Hub (`GET /api/chat/profile`).
 *
 * Nicht erreichbar, abgeschaltet oder 501 sind für die Fläche derselbe ehrliche Zustand:
 * es gibt hier keinen Chat. Ein Werfen würde die App beim Start stören — die klassische
 * Oberfläche darf durch einen fehlenden Chat nichts verlieren.
 */
export function createChatProfileClient({ api }: Http): ChatProfileClient {
  return {
    async profile(): Promise<ChatProfileView | null> {
      try {
        const view = await api<ChatProfileView>("/api/chat/profile");
        return view && view.enabled === true ? view : null;
      } catch {
        return null;
      }
    },
  };
}
