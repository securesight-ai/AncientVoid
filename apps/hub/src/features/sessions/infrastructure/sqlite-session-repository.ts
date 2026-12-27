/**
 * EPIC-P101 T101.19 / P106 T106.63 — SessionRepository über SQLite.
 * Composition reicht SessionsDb (HubDatabase); kein Platform-Import.
 */
import type { SessionRecord } from "@ancientvoid/contracts";
import type { SessionMetricsState } from "@ancientvoid/contracts";
import type { SessionRepository, SessionsDb } from "../application/ports.ts";
import { rowToRecord, type SessionRow } from "../application/session-row.ts";

/** Eine Session samt ihrer Effort-Stufe (ADR-0158, Nebentabelle). */
const SELECT_RECORDS = "SELECT s.*, e.effort, d.done_at, d.actor AS done_actor FROM sessions s LEFT JOIN session_efforts e ON e.session_id = s.id LEFT JOIN session_done d ON d.session_id = s.id";

/** Zeilen mit `session_id`, die mit der Session verschwinden. */
const SIDECAR_TABLES = [
  "session_done", "session_efforts", "workspace_services", "workspace_operations", "notifications", "drafts", "session_inputs", "approvals", "operations",
  "turn_metrics", "session_stat_facts", "gate_wait_facts", "tool_stat_facts", "recovery_facts", "checkout_tenants",
] as const;

/**
 * BUG-0430: im WAL-Modus wartet jeder Commit mit `synchronous = FULL` auf die Platte — im Hauptthread. Der Fortschritt
 * eines Ereignisstroms folgt deshalb dem Takt des Journals (`FSYNC_INTERVAL_MS` in `eventstore.ts`): es ist die Quelle
 * der Wahrheit und auch nicht öfter gesichert.
 */
const PROGRESS_SYNC_MS = 100;

function persistRecord(db: SessionsDb, record: SessionRecord): void {
  db
    .prepare(
      `INSERT INTO sessions (
         id, adapter, project, worktree_sha, model, status, created_at, budget_usd, adapter_version, last_seq,
         cost_usd, updated_at, tokens_est, park_reason, control_mode, harness, host_id, native_session_id,
         resume_version, log_offset, parent_session_id, observed_at, fork, input_revision, writer_client, writer_lease_until,
         archived, title, metric_counters, last_activity, pinned, permission_mode, title_source, persistent_worker, workspace_mode, workspace_baseline, auto_resume_on_limit,
         origin_intent, focus, handover_from
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         model = excluded.model,
         worktree_sha = excluded.worktree_sha,
         budget_usd = excluded.budget_usd,
         adapter_version = excluded.adapter_version,
         last_seq = excluded.last_seq,
         cost_usd = excluded.cost_usd,
         updated_at = excluded.updated_at,
         tokens_est = excluded.tokens_est,
         park_reason = excluded.park_reason,
         control_mode = excluded.control_mode,
         harness = excluded.harness,
         host_id = excluded.host_id,
         native_session_id = excluded.native_session_id,
         resume_version = excluded.resume_version,
         log_offset = excluded.log_offset,
         parent_session_id = excluded.parent_session_id,
         observed_at = excluded.observed_at,
         fork = excluded.fork,
         input_revision = excluded.input_revision,
         writer_client = excluded.writer_client,
         writer_lease_until = excluded.writer_lease_until,
         archived = excluded.archived,
         title = excluded.title,
         metric_counters = excluded.metric_counters,
         last_activity = excluded.last_activity,
         pinned = excluded.pinned,
         permission_mode = excluded.permission_mode,
         title_source = excluded.title_source,
         origin_intent = COALESCE(sessions.origin_intent, excluded.origin_intent),
         focus = excluded.focus,
         handover_from = COALESCE(sessions.handover_from, excluded.handover_from),
         persistent_worker = excluded.persistent_worker,
         workspace_mode = excluded.workspace_mode,
         workspace_baseline = excluded.workspace_baseline,
         auto_resume_on_limit = excluded.auto_resume_on_limit`,
    )
    .run(
      record.id,
      record.adapter,
      record.project,
      record.worktreeSha,
      record.model,
      record.status,
      record.createdAt,
      record.budgetUsd,
      record.adapterVersion,
      record.lastSeq,
      record.costUsd,
      record.updatedAt,
      record.tokensEst,
      record.parkReason,
      record.controlMode,
      record.harness,
      record.hostId,
      record.nativeSessionId,
      record.resumeVersion,
      record.logOffset,
      record.parentSessionId,
      record.observedAt,
      record.fork ? 1 : 0,
      record.inputRevision,
      record.writerClient,
      record.writerLeaseUntil,
      record.archived ? 1 : 0,
      record.title,
      JSON.stringify((record.metrics as SessionMetricsState).counters),
      record.lastActivity ? JSON.stringify(record.lastActivity) : null,
      record.pinned ? 1 : 0,
      record.permissionMode,
      record.titleSource,
      record.persistentWorker ? 1 : 0,
      record.workspaceMode === "unknown" ? null : record.workspaceMode,
      record.workspaceBaseline ? JSON.stringify(record.workspaceBaseline) : null,
      record.autoResumeOnLimit ? 1 : 0,
      record.originIntent ?? null,
      record.focus ? JSON.stringify(record.focus) : null,
      record.handoverFrom ?? null,
    );
  if (record.doneAt === null) db.prepare("DELETE FROM session_done WHERE session_id = ?").run(record.id);
  else db.prepare("INSERT INTO session_done (session_id, done_at, actor) VALUES (?, ?, ?) ON CONFLICT(session_id) DO UPDATE SET done_at = excluded.done_at, actor = excluded.actor").run(record.id, record.doneAt, record.doneBy ?? null);
  // ADR-0158: keine Stufe gewählt = keine Zeile.
  if (record.effort) db.prepare("INSERT INTO session_efforts (session_id, effort) VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET effort = excluded.effort").run(record.id, record.effort);
  else db.prepare("DELETE FROM session_efforts WHERE session_id = ?").run(record.id);
}



export class SqliteSessionRepository implements SessionRepository {
  private readonly db: SessionsDb;
  private readonly now: () => number;
  private syncedAt = 0;

  constructor(db: SessionsDb, now: () => number = () => performance.now()) {
    this.db = db;
    this.now = now;
  }

  list(): SessionRecord[] {
    return (
      this.db
        .prepare(`${SELECT_RECORDS} ORDER BY s.created_at DESC`)
        .all() as unknown as SessionRow[]
    ).map(rowToRecord);
  }

  get(sessionId: string): SessionRecord | undefined {
    const row = this.db
      .prepare(`${SELECT_RECORDS} WHERE s.id = ?`)
      .get(sessionId) as unknown as SessionRow | undefined;
    return row ? rowToRecord(row) : undefined;
  }

  persist(record: SessionRecord): void {
    persistRecord(this.db, record);
  }

  persistProgress(record: SessionRecord): void {
    const now = this.now();
    if (now - this.syncedAt >= PROGRESS_SYNC_MS) {
      // Ein voll gesicherter Commit bringt alle davor geschriebenen Zeilen mit auf die Platte.
      this.persist(record);
      this.syncedAt = now;
      return;
    }
    this.db.prepare("PRAGMA synchronous = NORMAL").run();
    try {
      persistRecord(this.db, record);
    } finally {
      this.db.prepare("PRAGMA synchronous = FULL").run();
    }
  }

  remove(sessionId: string): void {
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
  }

  purgeSidecars(sessionId: string): void {
    for (const table of SIDECAR_TABLES) this.db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(sessionId);
  }

  claimOriginIntent(sessionId: string, origin: string): void {
    this.db.prepare("UPDATE sessions SET origin_intent = ? WHERE id = ? AND origin_intent IS NULL").run(origin, sessionId);
  }
}
