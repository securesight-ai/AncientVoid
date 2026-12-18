/**
 * P101 T101.25 — die Session-HTTP eines Hosts: SessionClient (session-exklusive HTTP
 * und die aus HubApi übernommenen Aufrufe, T112.104). Bis T112.104 entstand sie aus
 * `{ ...hostApi(hostId), ...createSessionHttpClient(hostId) }` — der HubApi-Rest war
 * für die Session-Fläche unerreichbar und ist inzwischen bei app/ und den Features.
 */
import type { SessionAwareApi } from "../application/ports.ts";
import type { Http } from "../../../shared/session/http.ts";
import { createSessionHttpClient } from "./api.ts";

export type { SessionAwareApi };

export const createSessionAwareApi =
  (http: Http) =>
  (hostId?: string | null): SessionAwareApi =>
    createSessionHttpClient(http, hostId);
