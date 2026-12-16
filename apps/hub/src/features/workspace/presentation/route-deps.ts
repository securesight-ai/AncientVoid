import type { FastifyRequest } from "fastify";

/**
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * app.ts reicht weiterhin routeCtx durch (strukturell kompatibel).
 */
/** Ticket-Erzeugung und -Hash (Krypto liegt in infrastructure). */
export interface PreviewTicketCodec {
  issue(): string;
  hash(ticket: string): string;
}

export interface WorkspaceRouteDeps {
  projectRoots: readonly string[];
  projectIgnore?: readonly string[];
  sessions: {
    get(id: string): unknown;
    workspaceStatus(id: string): Promise<unknown>;
    workspaceServiceLogs(id: string, serviceId: string): Promise<unknown>;
    retryWorkspaceSetup(id: string, actor?: string): Promise<{ ok: boolean }>;
    workspaceService(
      id: string,
      serviceId: string,
    ): { state: string; port: number | null } | null;
    mainSyncCheck(id: string): Promise<unknown>;
    mainSyncApply(
      id: string,
      opts?: { conflictStrategy?: "abort" | "favor-session" },
    ): Promise<unknown>;
  };
  callerLabel: (req: FastifyRequest) => string | null;
}
