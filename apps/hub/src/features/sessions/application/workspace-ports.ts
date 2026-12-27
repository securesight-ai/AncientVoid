/**
 * EPIC-P106 T106.4 Teil 3b (Weg B1): Port-Formen für Freigaben und Workspace.
 * Aus `ports.ts` ausgegliedert, weil die Port-Formen dort das Zeilenbudget sprengen
 * würden; sie gehören weiterhin dem Verbraucher `sessions`. Composition bindet die
 * Implementierungen (apps/hub/src/composition/session-collaborators.ts).
 */
import type {
  ApprovalClass,
  ApprovalRequest,
  ApprovalStatus,
  MainSyncSettings,
  OperationKind,
  OperationState,
  PendingOperation,
  ToolAssessment,
  WorkspaceFailure,
  WorkspaceManifest,
  WorkspaceSetupApproval,
} from "@ancientvoid/contracts";

/**
 * EPIC-P106 T106.4 Teil 3b (Weg B1): die Formen, die sessions aus `approvals` und `workspace`
 * braucht — bewusst schmal (nur was sessions liest oder füllt) und kopiert statt in `shared/`
 * (AGENTS.md Regel 7). Die **Instanzen** bindet die Composition einmal (geteilte Identität ist
 * Semantik: `OperationStore`-Gedächtnis, Lease-Generation, Setup-Journal), sessions erzeugt sie nicht.
 */

/** Antwort der Freigabe-Stelle — sessions braucht nur die Kennung. */
interface FreigabeAntwort { readonly id: string }

/**
 * Freigabe-Warteschlange aus Sicht von sessions (erfüllt von approvals.ApprovalService).
 * Rückweg: Composition abonniert `onDecision` (kein Callback nachträglich).
 */
export interface ApprovalGate {
  create(sessionId: string, cls: Exclude<ApprovalClass, "read">, action: string, summary: string, reasonRequired?: boolean, timeoutMs?: number, assessment?: ToolAssessment | null): FreigabeAntwort;
  get(id: string): ApprovalRequest | undefined;
  /** Freigaben einer Session — sessions prüft den Status eines workspace.setup-Antrags. */
  list(status?: ApprovalStatus): readonly ApprovalRequest[];
}

/**
 * Protokoll freigegebener Operationen (erfüllt von approvals.OperationStore).
 * Dieselbe Instanz wie in knowledge/scan — `exact()` lebt von ihrem Gedächtnis.
 */
export interface OperationsJournal {
  create(id: string, sessionId: string, kind: OperationKind, payload: unknown, revision: number, actor: string | null): PendingOperation;
  get(id: string): PendingOperation | undefined;
  exact(id: string): PendingOperation | undefined;
  list(states: readonly OperationState[], sessionId?: string): PendingOperation[];
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean;
  setResponse(id: string, response: unknown): void;
  response(id: string): unknown;
  findToolRequest(sessionId: string, toolUseId: string): PendingOperation | undefined;
  intact(op: PendingOperation): boolean;
}

/** Basis, auf der ein Worktree entstand — Form von workspace.WorktreeBaseChoice. */
export type WorktreeBasis =
  | { source: "origin"; branch: string }
  | { source: "local"; reason: "off" }
  | { source: "local"; reason: "not-main-branch"; detail?: string }
  | { source: "local"; reason: "no-remote"; detail?: string }
  | { source: "local"; reason: "fetch-failed"; fetchReason: "timeout" | "auth" | "offline" | "unknown"; detail?: string };

/** Worktree-/Checkout-Isolation — erfüllt von workspace.WorktreeManager. */
export interface Workplace {
  pathFor(sessionId: string): string;
  branchFor(sessionId: string): string;
  hasWork(sessionId: string, baseSha: string | null, projectPath?: string): Promise<boolean>;
  apply(sessionId: string, projectPath: string, message: string): Promise<{ ok: true; into: string; commit: string; files: number } | { ok: false; detail: string }>;
  create(sessionId: string, projectPath: string, opts?: { mainSync?: MainSyncSettings | undefined; base?: "origin-main" | "local-head" | undefined }): Promise<{ path: string; baseSha: string; base: WorktreeBasis } | null>;
  mainBranchInfo?(projectPath: string, settings?: MainSyncSettings): Promise<{ mainBranch: string | null; originMainAvailable: boolean }>;
  remove(sessionId: string, projectPath: string): Promise<void>;
}

/** Ereignis-Rückruf der Workspace-Runtime — sessions emittiert damit System-Ereignisse. */
type WorkspaceEreignis = (kind: string, payload: Record<string, unknown>) => Promise<void>;

/** Antrag für Setup/Teardown — die Felder, die sessions füllt. */
interface WorkspaceLaufAntrag {
  sessionId: string;
  project: string;
  manifest: WorkspaceManifest;
  manifestHash: string;
  worktreePath: string;
  actor: string | null;
  emit: WorkspaceEreignis;
}

/** Ergebnis eines Setup-/Teardown-Laufs — sessions entscheidet nur ok/fehlgeschlagen. */
interface WorkspaceLaufErgebnis { readonly ok: boolean }

/** Zeile im Setup-/Teardown-Journal (nur was sessions liest). */
interface WorkspaceJournalZeile { readonly id: string; readonly kind: string; readonly state: string }

/** Setup-/Teardown-Laufzeit — erfüllt von workspace.WorkspaceRuntime. */
export interface WorkspaceLaufzeit {
  runSetup(input: WorkspaceLaufAntrag, kind?: "setup" | "retry"): Promise<WorkspaceLaufErgebnis>;
  runTeardown(input: WorkspaceLaufAntrag): Promise<WorkspaceLaufErgebnis>;
  reconcileAfterCrash(sessionId: string, emit: WorkspaceEreignis): Promise<number>;
  listJournal(sessionId: string): readonly WorkspaceJournalZeile[];
}

/** Dienstzeile eines Workspace-Services (nur was sessions liest). */
interface WorkspaceDienstZeile { readonly service_id: string; readonly state: string; readonly port: number | null; readonly pid: number | null; readonly updated_at: string }

/** Workspace-Dienste (Setup-Services) — erfüllt von workspace.ServiceSupervisor. */
export interface WorkspaceDienste {
  stopAll(sessionId: string, emit: WorkspaceEreignis): Promise<number>;
  reconcile(sessionId: string, emit: WorkspaceEreignis): number;
  list(sessionId: string): readonly WorkspaceDienstZeile[];
  service(sessionId: string, serviceId: string): { serviceId: string; state: string; port: number | null; pid: number | null } | null;
  logs(sessionId: string, serviceId: string): Promise<{ serviceId: string; tail: string; truncated: boolean; updatedAt: string } | null>;
}

/** Manifest-Zustimmungen — erfüllt von workspace.ManifestApprovalStore. */
export interface ManifestZustimmungen {
  approve(input: { project: string; manifestHash: string; baseSha: string; approvedBy: string }): unknown;
  isApproved(project: string, manifestHash: string): boolean;
}

/** Eine gehaltene Checkout-Lease (nur was sessions liest). */
interface CheckoutLeaseStand {
  readonly sessionId: string;
  readonly generation: number;
}

/** Versuch, die Lease zu bekommen — erfüllt von workspace.CheckoutLeaseStore#acquire. */
type CheckoutLeaseErwerb = { ok: true; generation: number } | { ok: false; ownerSessionId: string };

/** Lease auf einen direkten Checkout (ADR-0057) — erfüllt von workspace.CheckoutLeaseStore. */
export interface CheckoutLeases {
  get(checkoutId: string): CheckoutLeaseStand | null;
  acquire(checkoutId: string, sessionId: string, isActive: (ownerSessionId: string) => boolean): CheckoutLeaseErwerb;
  release(sessionId: string): void;
  holders(checkoutId: string, exceptSessionId?: string, isActive?: (sessionId: string) => boolean): string[];
  addTenant(checkoutId: string, sessionId: string): void;
  isTenant(checkoutId: string, sessionId: string): boolean;
}

/** Manifest-Auflösung — Form von workspace.ResolvedManifest. */
export type ManifestAufloesung =
  | { status: "none" }
  | { status: "ok"; manifest: WorkspaceManifest; manifestHash: string }
  | { status: "invalid"; manifestHash: string | null; reason: string };

/** Tor vor dem Workspace-Setup — Form von workspace.ManifestGate. */
export type ManifestPforte =
  | { ok: true; manifest: WorkspaceManifest; manifestHash: string }
  | { ok: false; kind: "invalid"; reason: string }
  | { ok: false; kind: "approval_required"; approval: WorkspaceSetupApproval };

/** Workspace-Zustand aus den Ereignissen — Form von workspace.FoldedWorkspaceState. */
export interface WorkspaceGefaltet { phase: "approval_required" | "preparing" | "ready" | "failed" | "needs_attention"; manifestHash: string | null; failure: WorkspaceFailure | null; serviceFailures: Record<string, WorkspaceFailure> }

/** Stand eines direkten Checkouts (ohne Kennung) — Form von workspace.checkoutState. */
export interface CheckoutZustand { head: string | null; branch: string | null; dirty: string[]; dirtyTruncated: boolean; isGit: boolean }

/** Session, die auf origin/main wartet — Form von workspace.MainSyncCandidate. */
export interface MainSyncKandidat { sessionId: string; projectPath: string; workdir: string; waiting: boolean }

/** Rückstand/Messung eines Branches — Form von workspace.MainSyncMeasure. */
interface MainSyncMessung { readonly branch: string; readonly behind: number; readonly ahead: number; readonly clean: boolean; readonly checkedAt: string }

/** Probelauf des Merges — Form von workspace.MainSyncDryRun. */
interface MainSyncProbelauf { readonly clean: boolean; readonly conflicts: string[] }

/** Ergebnis des Eingliederungsversuchs — Form von workspace.MainSyncApplyOutcome. */
type MainSyncAnwendErgebnis =
  | { outcome: "applied"; from: string; to: string; files: string[]; autoResolved?: string[] }
  | { outcome: "conflict"; files: string[] }
  | { outcome: "skipped"; reason: "dirty-worktree" | "up-to-date"; detail?: string };

/** Maschine für main→session-Branch (ADR-0088) — erfüllt von workspace.MainSyncEngine. */
export interface MainSyncMaschine {
  measure(worktreePath: string, branch: string): Promise<MainSyncMessung>;
  dryRun(worktreePath: string, branch: string): Promise<MainSyncProbelauf>;
  apply(worktreePath: string, branch: string, opts?: { message?: string; conflictStrategy?: "abort" | "favor-session" }): Promise<MainSyncAnwendErgebnis>;
}
