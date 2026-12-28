import type { FastifyRequest } from "fastify";
import type {
  Ack,
  ActionDefinition,
  AttachmentRecord,
  EmittedEvent,
  FormatRequest,
  FormatResult,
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
  /** EPIC-P119 T119.6 (ADR-0156): die Composition reicht hier die Lese-Sicht der Befehle an den Browser-Dienst weiter. */
  followActions?: (runs: { list(sessionId: string): readonly { status: string; output: string }[] }) => void;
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
      formatText(root: string, path: string, draft: FormatRequest, opts: { trusted: boolean }): Promise<FormatResult | null>;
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
