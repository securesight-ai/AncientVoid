import type { ConversationMeaningResponse, ConversationSearchResponse } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatSearchPort } from "../application/ports.ts";

/** Gesprächssuche über `GET /api/search/conversations` und `…/meaning` (ADR-0191). */
export function createChatSearchPort({ http }: { http: Http }): ChatSearchPort {
  return {
    words: ({ project, q, from, to }, signal) => {
      const query = new URLSearchParams({ project, q });
      if (from) query.set("from", from.toISOString());
      if (to) query.set("to", to.toISOString());
      return http.api<ConversationSearchResponse>(`/api/search/conversations?${query}`, { signal });
    },
    meaning: ({ project, q }, signal) =>
      http.api<ConversationMeaningResponse>(`/api/search/conversations/meaning?${new URLSearchParams({ project, q })}`, { signal }),
  };
}
