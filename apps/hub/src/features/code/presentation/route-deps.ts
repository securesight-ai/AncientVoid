import type { FastifyRequest } from "fastify";
import type {
  Ack,
  ActionDefinition,
  AttachmentRecord,
  EmittedEvent,
  ProjectTrust,
  SteerInput,
} from "@ancientvoid/contracts";
import type { CodeIo } from "../application/ports.ts";
import type { SessionDiff } from "../application/session-diff-port.ts";

/**
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 * routes.ts reicht Felder aus dem bestehenden ctx durch.
 */
export interface CodeRouteDeps {
  /** Datei-I/O dieser Instanz — die Composition reicht `createNodeCodeIo()` durch. */
  io: CodeIo;
  /** P112 T112.11: Session-Diff aus sessions, gebunden in composition. */
  sessionDiff: SessionDiff;
  deps: {
    dataDir?: string;
    attachments?: {
      get(id: string): AttachmentRecord | undefined;
      pathOf(id: string): string;
      bySource(sessionId: string, path: string): AttachmentRecord | undefined;
    };
    settings?: {
      get(key: string): string | null;
    };
    trust?: {
      get(project: string): ProjectTrust;
      set(project: string, trusted: boolean, by: string | null): ProjectTrust;
    };
    diagnostics: {
      runDiagnostics(root: string, path: string, opts: { trusted: boolean }): Promise<unknown>;
    };
    actions?: ActionDefinition[];
  };
  projectRoots: readonly string[];
  sessions: {
    get(id: string): { id: string; project: string; worktreeSha: string | null } | undefined;
    workdirOf(id: string): string | undefined;
    recordHubEvents(sessionId: string, events: EmittedEvent[]): Promise<unknown>;
    steer(
      sessionId: string,
      input: SteerInput,
      actor?: string,
      meta?: { inputId?: string; allowSecrets?: boolean },
    ): Promise<Ack>;
  };
  callerLabel: (req: FastifyRequest) => string | null;
}
