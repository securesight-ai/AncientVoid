import type { FastifyRequest } from "fastify";
import type { PromptAttachment, SessionRecord, SharedPosition } from "@ancientvoid/contracts";
import type { SessionDiff, SessionsDb } from "../application/ports.ts";
import type { SessionsApi } from "../application/api.ts";
import type { InferenceFaehigkeiten } from "@ancientvoid/contracts";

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
      /** Gebrauch bindet den Anhang an die Sitzung — ohne Bindung räumt ihn nie jemand weg. */
      bind(ids: readonly string[], sessionId: string): Promise<number>;
    };
    /** Bildfähigkeit je Modell, wie die Engine sie meldet (PR #2047) — fehlt sie, wird nichts abgelehnt. */
    faehigkeiten?: () => Promise<InferenceFaehigkeiten>;
    /** Zusatzanfrage bei fehlenden Weiterfragen (Plan Schritt 9): der Vorrat prüft Lücke und Merker. */
    folgefragen?: (sitzungsId: string, ereignisse: readonly { type: string; seq: number; payload: unknown }[]) => Promise<{ folgefragen: readonly string[]; grund: string | null }>;
    /** ADR-0193: Standort des Menschen für dieses Gespräch, nur im Speicher. */
    sharePosition?: (sessionId: string, position: SharedPosition | null) => void;
    db: SessionsDb;
    settings?: {
      get(key: string): string | null;
      set(key: string, value: string): void;
    };
  };
  sessions: SessionsApi;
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
