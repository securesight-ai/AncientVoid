import type { FastifyRequest } from "fastify";
import type { PromptAttachment, SessionRecord } from "@ancientvoid/contracts";
import type { SessionDiff, SessionsDb } from "../application/ports.ts";
import type { SessionsService } from "../application/sessions-service.ts";

/**
 * T106.67: schmales Deps-Interface der Sessions-HTTP-Fläche statt RouteContext (P112 N5).
 * app.ts reicht weiterhin `routeCtx` strukturell durch.
 */
export interface SessionsRouteDeps {
  /** P112 T112.11: Session-Diff (git), gebunden in composition / Feature-Tür. */
  sessionDiff: SessionDiff;
  deps: {
    attachments?: {
      resolve(ids: readonly string[]): Promise<PromptAttachment[]>;
    };
    db: SessionsDb;
    settings?: {
      get(key: string): string | null;
      set(key: string, value: string): void;
    };
  };
  sessions: SessionsService;
  projectRoots: readonly string[];
  hostId: string;
  catalogRootFor: (project: string) => Promise<string | undefined>;
  callerLabel: (req: FastifyRequest) => string | null;
  withAttachCmd: <T extends SessionRecord>(
    session: T,
  ) => Promise<T & { attachCmd?: string; openCmd?: string; worktree?: { path: string; branch: string } }>;
  loops: {
    assertStartable(spec: unknown): unknown;
    toStartSpec(spec: unknown, ctx: { project: string; goal?: string }): unknown;
    sessionTitle(spec: unknown, project: string): Promise<string | undefined>;
  };
}
