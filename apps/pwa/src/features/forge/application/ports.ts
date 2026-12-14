/** Port-Typen für forge (T112.82) — kein shared/api-Import. */

type ForgePipelineStatus = string;

interface ForgeMrRef {
  host: string;
  projectId: number;
  projectPath?: string;
  mrIid: number;
}

export interface ForgePipelineSummary {
  id: number;
  iid: number | null;
  status: ForgePipelineStatus;
  sha: string | null;
  ref: string;
  webUrl: string;
  createdAt: string | null;
}

export interface ForgeJobSummary {
  id: number;
  name: string;
  status: ForgePipelineStatus;
  stage: string;
  kind: "job" | "bridge";
  downstreamPipelineId: number | null;
  allowFailure: boolean;
  webUrl: string;
}

interface ForgeThreadNote {
  author: string;
  body: string;
  system: boolean;
  createdAt: string | null;
}

export interface ForgeThread {
  id: string;
  resolved: boolean;
  notes: ForgeThreadNote[];
}

export interface ForgeMrSummary {
  ref: ForgeMrRef;
  title: string;
  state: string;
  draft: boolean;
  sourceBranch: string;
  targetBranch: string;
  sha: string | null;
  webUrl: string;
  author: string;
  updatedAt: string | null;
}

export interface ForgeIssueSummary {
  host: string;
  projectId: number;
  iid: number;
  title: string;
  description: string;
  state: string;
  author: string;
  webUrl: string;
  labels: string[];
}

export interface ForgeLink {
  sessionId: string;
  mr: ForgeMrRef;
  lastSha: string | null;
  lastFetchedAt: string | null;
  createdAt: string;
}

export interface ForgeOperation {
  id: string;
  kind: "feedback_send" | "draft_mr";
  state: "pending" | "done" | "failed" | "uncertain";
  sha: string | null;
  pipelineId: number | null;
  jobId: number | null;
  detail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ForgeTraceView {
  jobId: number;
  pipelineId: number | null;
  sha: string | null;
  fetchedAt: string;
  sizeBytes: number;
  truncated: boolean;
  preview: string;
}

export interface ForgeOverview {
  link: ForgeLink | null;
  sessionBranch: string | null;
  sessionHead: string | null;
  mr: ForgeMrSummary | null;
  pipelines: ForgePipelineSummary[];
  pipelineStaleError?: string | null;
  cachedAt: string | null;
  staleError: string | null;
  shaDrift: boolean;
  journalSkippedLines: number;
}

export interface DraftMrPlan {
  branch: string;
  commitsAhead: Array<{ sha: string; subject: string }>;
  pushNeeded: boolean;
  host: string;
  projectId: number | null;
  projectPath: string;
  targetBranch: string;
  suggestedTitle: string;
  sessionTitle: string | null;
}

export interface DraftMrResult {
  ok: boolean;
  webUrl: string | null;
  detail: string | null;
  state: "pending" | "done" | "failed" | "uncertain";
}

/** Session-Felder, die ForgePanel braucht (kein SessionRecord aus shared/api). */
export interface ForgeSessionRef {
  id: string;
  project: string;
  adapter: string;
  hostId?: string;
}

export interface ForgeCreatedSession {
  id: string;
}

interface ForgeSourceRef {
  id: string;
  kind: "forge";
  label: string;
  excerpt: string;
  hash: string;
  view: "forge";
}

/** Port: Hub-HTTP für Forge. */
export interface ForgeClient {
  forgeOverview(id: string): Promise<ForgeOverview>;
  forgeLink(id: string, url: string): Promise<{ link: ForgeLink }>;
  forgeUnlink(id: string): Promise<{ ok: boolean }>;
  forgeJobs(
    id: string,
    pipelineId: number,
  ): Promise<{ items: ForgeJobSummary[]; cachedAt: string; staleError: string | null }>;
  forgeThreads(
    id: string,
  ): Promise<{ items: ForgeThread[]; truncated: boolean; cachedAt: string; staleError: string | null }>;
  forgeTrace(id: string, jobId: number, pipelineId: number | null): Promise<ForgeTraceView>;
  forgeIssues(
    id: string,
  ): Promise<{
    host: string;
    projectId: number;
    items: ForgeIssueSummary[];
    truncated: boolean;
    cachedAt: string;
    staleError: string | null;
  }>;
  forgeFeedbackPreview(
    id: string,
    body: { finding: string; pipelineId?: number; jobId?: number; threadId?: string },
  ): Promise<{ prompt: string }>;
  forgeFeedbackSend(
    id: string,
    body: { operationId: string; finding: string; pipelineId?: number; jobId?: number; threadId?: string },
  ): Promise<{ ok: boolean; prompt?: string; detail?: string }>;
  forgeMrPlan(id: string): Promise<DraftMrPlan>;
  forgeMrCreate(
    id: string,
    body: { operationId: string; title: string; description: string; targetBranch: string; push: boolean },
  ): Promise<DraftMrResult>;
  forgeOperations(id: string): Promise<{ items: ForgeOperation[]; journalSkippedLines: number }>;
  createSession(body: {
    adapter?: string;
    project: string;
    title?: string;
    prompt?: string;
  }): Promise<ForgeCreatedSession>;
}

/** Port: Host-Routing ohne shared/api. */
export interface ForgeApiPort {
  forHost(hostId?: string | null): ForgeClient;
}

/** Port: Route/Quellen ohne Feature→app-/sources-Import. */
export interface ForgeShell {
  sessionHash(sessionId: string, hostId?: string | null): string;
  addSource(target: string, ref: ForgeSourceRef): void;
}
