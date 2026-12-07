import type { ForgeLink, ForgeMrRef, ForgeOperation, ForgeTraceView, MrUrlIdentity, RemoteIdentity } from "@ancientvoid/contracts";
import type { GlabRunner } from "./gitlab-client.ts";

/**
 * EPIC-P106 T106.49 (Weg B1, D1): das forge-Feature kennt kein `@ancientvoid/core`. Das Git-Plumbing
 * (remote, branch, sha, push) gehört dem Kern und wird als Hafen gereicht — verdrahtet in der
 * Composition. Beschrieben sind nur die Verfahren, die die Forge-Fläche braucht.
 */
export interface ForgeGit {
  parseRemoteUrl(url: string): RemoteIdentity;
  parseMrUrl(url: string): MrUrlIdentity;
  remoteUrl(workdir: string): Promise<string | null>;
  currentBranch(workdir: string): Promise<string | null>;
  headSha(workdir: string): Promise<string | null>;
  commitsAhead(workdir: string, baseRef: string, max?: number): Promise<Array<{ sha: string; subject: string }>>;
  remoteBranchSha(workdir: string, branch: string): Promise<string | null>;
  pushBranch(workdir: string, branch: string): Promise<void>;
}

/** Das Journal der Forge-Fläche (JSONL + Snapshot) — die Fläche beschreibt, was sie braucht. */
export interface ForgeJournal {
  getLink(sessionId: string): ForgeLink | null;
  linkMr(sessionId: string, mr: ForgeMrRef): ForgeLink;
  unlinkMr(sessionId: string): boolean;
  recordFetch(sessionId: string, sha: string | null): void;
  listOperations(sessionId: string): ForgeOperation[];
  recordFeedback(
    sessionId: string,
    entry: { operationId: string; ok: boolean; detail: string | null; sha: string | null; pipelineId: number | null; jobId: number | null },
  ): void;
  recordDraftMr(sessionId: string, operation: Omit<ForgeOperation, "createdAt" | "updatedAt"> & { createdAt?: string }): ForgeOperation;
  skippedLines(sessionId: string): number;
}

/** Cache-Antwort des Dienstes: letzter guter Wert plus ehrliche Fehlerklasse (K10). */
export interface ForgeCacheEntry<T> {
  data: T;
  fetchedAt: string;
  /** gesetzt, wenn dieser Wert aus dem Cache stammt und der Frischversuch fehlschlug */
  staleError: string | null;
}

/** Was die presentation-Schicht vom Forge-Dienst erreicht (D2: Typen aus application). */
export interface ForgeServiceApi {
  readonly store: ForgeJournal;
  readonly run: GlabRunner;
  cached<T>(key: string, fetcher: () => Promise<T>): Promise<ForgeCacheEntry<T>>;
  invalidate(prefix: string): void;
  traceView(args: { sessionId: string; jobId: number; pipelineId: number | null; sha: string | null; fetch: () => Promise<string> }): Promise<ForgeTraceView>;
}
