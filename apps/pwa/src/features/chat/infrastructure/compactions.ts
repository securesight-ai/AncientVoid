import type { VerdichtungsMitte } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatCompactionPort } from "../application/ports.ts";

/**
 * Die gemessenen Verdichtungsläufe kommen vom Hub (`GET /api/chat/compactions`).
 *
 * Antwortet der Hub nicht oder ist die Tabelle noch leer, ist das keine Meldung wert: die
 * Fläche lässt dann die Zahl weg und zeigt nur die vergangene Zeit.
 */
export function createChatCompactionPort(deps: { http: Http }): ChatCompactionPort {
  const http = deps.http;
  return {
    async compactions(): Promise<VerdichtungsMitte[]> {
      const antwort = await http
        .api<{ grundlagen?: VerdichtungsMitte[] }>("/api/chat/compactions")
        .catch(() => null);
      return antwort?.grundlagen ?? [];
    },
  };
}
