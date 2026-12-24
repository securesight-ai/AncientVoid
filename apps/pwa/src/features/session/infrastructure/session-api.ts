/**
 * P101 T101.25 — die Session-HTTP eines Hosts: SessionClient (session-exklusive HTTP
 * und die aus HubApi übernommenen Aufrufe, T112.104). Bis T112.104 entstand sie aus
 * `{ ...hostApi(hostId), ...createSessionHttpClient(hostId) }` — der HubApi-Rest war
 * für die Session-Fläche unerreichbar und ist inzwischen bei app/ und den Features.
 */
import type { SessionAwareApi } from "../application/ports.ts";
import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { createSessionHttpClient } from "./api.ts";

export type { SessionAwareApi };

/**
 * Je Host genau ein Client (BUG-0463): Effekte führen ihn in ihren Abhängigkeiten, ein neues Objekt je
 * Aufruf ließe sie bei jedem Zeichnen neu laden. Schlüssel ist der entfernte Host, nicht die rohe Id —
 * die eigene Id lernt der Hub erst beim Start, und davor zeigte derselbe Client auf den falschen Pfad.
 */
export const createSessionAwareApi = (http: Http) => {
  const clients = new Map<string | null, SessionAwareApi>();
  return (hostId?: string | null): SessionAwareApi => {
    const key = remoteHost(hostId);
    let client = clients.get(key);
    if (!client) clients.set(key, (client = createSessionHttpClient(http, key)));
    return client;
  };
};
