import type { Http } from "../../../shared/session/http.ts";
import type {
  CreateDiscoverySessionBody,
  DiscoveryClient,
  DiscoveryOpenedSession,
  DiscoveryPage,
} from "../application/ports.ts";

/** Feature-eigene Discovery-HTTP (aus shared/api.ts herausgelöst, T112.80). */
export function createDiscoveryHttpClient({ api }: Http): DiscoveryClient {
  return {
    adapters: () => api<{ id: string }[]>("/api/adapters"),
    discovery: (cursor = 0, limit = 50, filter: { q?: string; adapter?: string } = {}) =>
      api<DiscoveryPage>(
        `/api/discovery?cursor=${cursor}&limit=${limit}${filter.q ? `&q=${encodeURIComponent(filter.q)}` : ""}${filter.adapter ? `&adapter=${encodeURIComponent(filter.adapter)}` : ""}`,
      ),
    session: (id) => api<DiscoveryOpenedSession>(`/api/sessions/${id}`),
    createSession: (body: CreateDiscoverySessionBody) =>
      api<DiscoveryOpenedSession>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  };
}
