import type { EndpointEntry, EndpointKind, VoidWardenConnection } from "../../../shared/api.ts";

/** Port: Settings-Connections-HTTP (T101.26). */
export interface ConnectionsClient {
  connections(): Promise<{
    voidwarden: VoidWardenConnection[];
    endpoints: EndpointEntry[];
    forge?: { github?: { tokenFile: string | null; present: boolean } };
  }>;
  addVoidWarden(body: { name: string; endpoint?: string }): Promise<{ connection: VoidWardenConnection; token: string }>;
  updateVoidWarden(
    id: string,
    body: { name: string; endpoint?: string; rotate?: boolean },
  ): Promise<{ connection: VoidWardenConnection; token?: string }>;
  removeVoidWarden(id: string): Promise<{ ok: boolean }>;
  addEndpoint(body: {
    name: string;
    kind: EndpointKind;
    baseUrl: string;
    apiKey?: string | null;
    models: string[];
  }): Promise<{ endpoint: EndpointEntry }>;
  updateEndpoint(
    id: string,
    body: {
      name: string;
      kind: EndpointKind;
      baseUrl: string;
      apiKey?: string | null;
      models: string[];
    },
  ): Promise<{ endpoint: EndpointEntry }>;
  removeEndpoint(id: string): Promise<{ ok: boolean }>;
  probeEndpoint(id: string): Promise<{ endpoint: EndpointEntry }>;
  connectionSetGitHubToken(token: string): Promise<{ ok: true; tokenFile: string; present: boolean }>;
}
