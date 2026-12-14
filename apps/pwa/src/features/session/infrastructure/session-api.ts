/**
 * P101 T101.25 — HubApi + SessionClient (session-exklusive HTTP nur im Client).
 */
import { hostApi } from "../session-deps.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { createSessionHttpClient } from "./api.ts";

export type { SessionAwareApi };

export function sessionAwareApi(hostId?: string | null): SessionAwareApi {
  return { ...hostApi(hostId), ...createSessionHttpClient(hostId) };
}
