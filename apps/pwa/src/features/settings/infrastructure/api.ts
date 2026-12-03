/**
 * P101 T101.26 — Connections-HTTP (aus shared/api.ts herausgelöst).
 */
import { api } from "../../../shared/session/http.ts";
import type { EndpointEntry, EndpointKind, VoidWardenConnection } from "../../../shared/api.ts";
import type { ConnectionsClient } from "../application/ports.ts";

export function createConnectionsHttpClient(): ConnectionsClient {
  return {
    connections: () =>
      api<{
        voidwarden: VoidWardenConnection[];
        endpoints: EndpointEntry[];
        forge?: { github?: { tokenFile: string | null; present: boolean } };
      }>("/api/connections"),
    connectionSetGitHubToken: (token) =>
      api<{ ok: true; tokenFile: string; present: boolean }>("/api/connections/forge/github", {
        method: "PUT",
        body: JSON.stringify({ token }),
      }),
    addVoidWarden: (body) =>
      api<{ connection: VoidWardenConnection; token: string }>("/api/connections/voidwarden", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateVoidWarden: (id, body) =>
      api<{ connection: VoidWardenConnection; token?: string }>(`/api/connections/voidwarden/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    removeVoidWarden: (id) =>
      api<{ ok: boolean }>(`/api/connections/voidwarden/${id}`, { method: "DELETE", body: "{}" }),
    addEndpoint: (body) =>
      api<{ endpoint: EndpointEntry }>("/api/connections/endpoints", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateEndpoint: (id, body) =>
      api<{ endpoint: EndpointEntry }>(`/api/connections/endpoints/${id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    removeEndpoint: (id) =>
      api<{ ok: boolean }>(`/api/connections/endpoints/${id}`, { method: "DELETE", body: "{}" }),
    probeEndpoint: (id) =>
      api<{ endpoint: EndpointEntry }>(`/api/connections/endpoints/${id}/probe`, {
        method: "POST",
        body: "{}",
      }),
  };
}
