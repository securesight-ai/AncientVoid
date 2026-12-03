/**
 * P101 T101.25 — HubApi + SessionClient (session-exklusive HTTP nur im Client).
 */
import { hostApi } from "../../shared/api.ts";
import type { SessionAwareApi } from "./application/ports.ts";
import { createSessionHttpClient } from "./infrastructure/api.ts";

export type { SessionAwareApi };

export function sessionAwareApi(hostId?: string | null): SessionAwareApi {
  return { ...hostApi(hostId), ...createSessionHttpClient(hostId) };
}
