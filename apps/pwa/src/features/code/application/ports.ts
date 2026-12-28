
/** Kopie aus app/workspace/content.ts (EPIC-P112 T112.146): Kachelinhalt, wie das Raster ihn oeffnet. */
type OpenContent =
  | { kind: "page"; page: "new" | "approvals" | "settings" | "media" | "analyse" | "pc" | "status" | "vault" | "swarms" | "fabric" | "automationen" | "statistics" | "terminal" | "releasenotes" | "pentest" | "mockups" | "netz"; vaultFile?: string; vaultTab?: "wissen"; statTab?: "hosts" | "metriken" | "inferenz" | "evaluation"; hash?: string }
  | { kind: "session"; tab: "chat" | "verlauf" | "bericht" | "diff" | "graph" | "git" | "datei" | "forge" | "suche" | "code" | "umgebung"; file?: string; code?: { path: string; line: number | null }; seq?: number; seqAt?: number }
  | { kind: "file"; target: string; path: string; sha?: string }
  | { kind: "search" }
  | { kind: "browser" }
  | { kind: "devices" };
/** Port-Typen für code (T112.79) — kein shared/api-Import. */

export interface WorkspaceIdentity {
  kind: "session" | "project";
  sessionId: string | null;
  root: string;
  branch: string | null;
  head: string | null;
  base: string | null;
}

interface CodeMatch {
  path: string;
  line: number;
  column: number;
  text: string;
  kind: "definition" | "match";
}

export interface CodeSearchResult {
  identity: WorkspaceIdentity;
  engine: "ripgrep" | "git-grep";
  matches: CodeMatch[];
  truncated: boolean;
}

export interface CodeFile {
  identity: WorkspaceIdentity;
  path: string;
  language: string;
  bytes: number;
  lines: number;
  content: string;
  truncated: boolean;
  binary: boolean;
  blobSha: string | null;
  changed: { additions: number; deletions: number } | null;
}

export interface ActionDefinition {
  id: string;
  label: string;
  kind: "test" | "git" | "tool";
  source?: string;
  argv: string[];
  params: Record<string, { description: string; pattern: string; optional: boolean }>;
  readOnly: boolean;
  timeoutMs: number;
  longRunning?: boolean;
}

export interface ActionRun {
  id: string;
  sessionId: string;
  actionId: string;
  argv: string[];
  status: "running" | "succeeded" | "failed" | "timeout" | "stopped";
  exitCode: number | null;
  startedAt: string;
  endedAt: string | null;
  actor: string | null;
  output: string;
  outputTruncated: boolean;
}

export type CodeTarget = {
  path: string;
  line: number | null;
};

export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: OpenContent;
};

/** Port: Hub-HTTP für Code-Suche/-Viewer/-Actions. */
export interface CodeClient {
  codeSearch(sessionId: string, q: string, mode: "text" | "symbol"): Promise<CodeSearchResult>;
  codeFile(sessionId: string, path: string): Promise<CodeFile>;
  sessionActions(sessionId: string): Promise<{ actions: ActionDefinition[]; runs: ActionRun[] }>;
  runAction(sessionId: string, actionId: string, params: Record<string, string>): Promise<ActionRun>;
  stopAction(sessionId: string, runId: string): Promise<ActionRun>;
}

/** Port: Host-Routing ohne shared/api. */
export interface CodeApiPort {
  forHost(hostId?: string | null): CodeClient;
}

/** Port: Route/Command-Felder aus app (kein Feature→app-/command-context-Import). */
export interface CodeShell {
  codeHash(sessionId: string, path: string, line: number | null, hostId?: string | null): string;
  sessionHash(sessionId: string, hostId?: string | null): string;
  /** code hat genau ein Textfeld: die Code-Suche. */
  registerField(id: "code_query", field: { get: () => string; set: (v: string) => void }): () => void;
  touchField(id: "code_query"): void;
  /** EPIC-P119 T119.6: Arbeitsplatz öffnen; url null lässt die Adressleiste leer. */
  openBrowser(sessionId: string, url: string | null): void;
  /** Antwortentwurf dieser Session — bei Text kein automatisches Öffnen (AC-P119-4). */
  replyDraft(sessionId: string): string;
}
