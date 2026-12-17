/** DTOs von Diff und Review-Notizen (T112.104) — aus `shared/api.ts` herausgelöst; nur die Session liest sie. */

/** T2.2: one structured hunk — `functionContext` is git's own real
 * function/section-context heuristic (absent for some hunks/languages,
 * never guessed when missing). `collapsed` means `body` is a short
 * preview under K3, not the full hunk — fetch the rest via
 * `hubApi.sessionDiffHunk()`. */
export interface DiffHunk {
  header: string;
  functionContext: string | null;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  body: string;
  collapsed: boolean;
}

/** T1.6-4/T1.6-5 → T2.2 — shared by the Bericht tab's file count and the
 * Diff tab's patch view. `error` names a real reason (no git repo, no
 * changes) rather than a silently empty result. */
export interface SessionDiffFile {
  path: string;
  additions: number;
  deletions: number;
  binary: boolean;
  hunks: DiffHunk[];
}

/** AC-P2-1: ein Commit seit baseRef mit eigenem per-File-Diff — die
 * Diff-Ansicht gliedert danach in einen Abschnitt pro Commit. */
export interface DiffCommit {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  subject: string;
  files: SessionDiffFile[];
  /** Teilbefund: Commit-Diff ueber der Groessenkante des Hubs (BUG-0204). */
  oversize?: { files: number | null; changedLines: number | null };
}

export interface SessionDiffResult {
  /** ADR-0057: bei „Projekt direkt“ — beim Start schon geänderte Pfade gehören nicht der Session. */
  baseline?: { dirtyAtStart: string[]; dirtyTruncated: boolean; headAtStart: string | null; branchAtStart: string | null };
  /** Seit AC-P2-1 nur der uncommittete Rest seit HEAD — der committete
   * Teil liegt in `commits[]`. */
  files: SessionDiffFile[];
  /** AC-P2-1: Commits seit baseRef, ältester zuerst. */
  commits: DiffCommit[];
  commitsTruncated?: boolean;
  patch: string;
  truncated: boolean;
  /** T2.2: the real ref this diff was computed against — the session's
   * worktree base_sha (T2.1) when isolated, else the literal "HEAD". */
  baseRef: string;
  /** EPIC-P117 T117.12: HEAD des Arbeitsorts beim Laden — der Stand, den eine Zweitmeinung dieses Diffs nennt (ADR-0155 §1); ohne Commit null, ältere Hubs: nicht da. */
  headSha?: string | null;
  error?: string;
}

/** EPIC-P36 / ADR-0055: eine Review-Notiz mit Diff-Identität (PWA-Kopie
 * des Contract-Typs, wie SessionDiffResult — der PWA-Client bleibt vom
 * Hub-Paket entkoppelt). */
export type ReviewNoteStatus = "draft" | "sent" | "open" | "done";
type ReviewAnchorState = "valid" | "stale" | "unclear";

export interface ReviewNoteView {
  id: string;
  sessionId: string;
  basis: {
    baseRef: string;
    headSha: string | null;
    scope: { kind: "commit"; sha: string } | { kind: "uncommitted" };
  };
  anchor: { path: string; side: "old" | "new"; startLine: number; endLine: number; excerpt: string };
  text: string;
  status: ReviewNoteStatus;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  operationId: string | null;
  sendDetail: string | null;
  anchorState: ReviewAnchorState;
  staleReason: string | null;
}

export interface CreateReviewNoteBody {
  basis: { baseRef: string; headSha?: string | null; scope: { kind: "commit"; sha: string } | { kind: "uncommitted" } };
  anchor: ReviewNoteView["anchor"];
  text: string;
}
