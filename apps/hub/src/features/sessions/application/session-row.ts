import { MetricCounters, SessionFocus, metricsState, type SessionRecord } from "@ancientvoid/contracts";


/** Raw SQLite row shape (snake_case) for the sessions table. */
export interface SessionRow {
  id: string;
  adapter: string;
  project: string;
  worktree_sha: string | null;
  model: string | null;
  permission_mode: string | null;
  effort: string | null;
  status: string;
  created_at: string;
  budget_usd: number | null;
  adapter_version: string;
  last_seq: number;
  cost_usd: number;
  updated_at: string;
  tokens_est: number;
  park_reason: string | null;
  control_mode: string;
  harness: string;
  host_id: string;
  native_session_id: string | null;
  resume_version: number;
  log_offset: number | null;
  parent_session_id: string | null;
  observed_at: string | null;
  fork: number;
  input_revision: number;
  writer_client: string | null;
  writer_lease_until: string | null;
  archived: number;
  title: string | null;
  title_source: string | null;
  origin_intent: string | null;
  focus: string | null;
  handover_from: string | null;
  metric_counters: string;
  last_activity: string | null;
  pinned: number;
  persistent_worker: number;
  workspace_mode: string | null;
  workspace_baseline: string | null;
  done_at: string | null | undefined;
  done_actor: string | null | undefined;
  auto_resume_on_limit: number;
}

function activity(raw: string | null | undefined): SessionRecord["lastActivity"] {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { text?: unknown; type?: unknown; at?: unknown };
    return typeof v.text === "string" && typeof v.type === "string" && typeof v.at === "string" ? { text: v.text, type: v.type, at: v.at } : null;
  } catch {
    return null;
  }
}

function counters(raw: string | null | undefined): MetricCounters {
  try {
    return MetricCounters.parse(JSON.parse(raw ?? "{}"));
  } catch {
    return MetricCounters.parse({});
  }
}

export function rowToRecord(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    adapter: row.adapter,
    project: row.project,
    worktreeSha: row.worktree_sha,
    workspaceMode: row.workspace_mode === "worktree" || row.workspace_mode === "direct" ? row.workspace_mode : "unknown",
    workspaceBaseline: row.workspace_baseline ? (JSON.parse(row.workspace_baseline) as SessionRecord["workspaceBaseline"]) : null,
    model: row.model,
    permissionMode: row.permission_mode ?? null,
    effort: row.effort ?? null,
    status: row.status as SessionRecord["status"],
    createdAt: row.created_at,
    budgetUsd: row.budget_usd,
    adapterVersion: row.adapter_version,
    lastSeq: row.last_seq,
    costUsd: row.cost_usd,
    updatedAt: row.updated_at,
    tokensEst: row.tokens_est,
    parkReason: row.park_reason as SessionRecord["parkReason"],
    controlMode: row.control_mode as SessionRecord["controlMode"],
    harness: row.harness as SessionRecord["harness"],
    hostId: row.host_id,
    nativeSessionId: row.native_session_id,
    resumeVersion: row.resume_version,
    logOffset: row.log_offset,
    parentSessionId: row.parent_session_id,
    observedAt: row.observed_at,
    fork: row.fork === 1,
    inputRevision: row.input_revision,
    writerClient: row.writer_client,
    writerLeaseUntil: row.writer_lease_until,
    archived: row.archived === 1,
    title: row.title ?? null,
    titleSource: row.title_source === "ai" || row.title_source === "manual" ? row.title_source : "auto",
    originIntent: row.origin_intent,
    focus: row.focus ? SessionFocus.parse(JSON.parse(row.focus)) : null,
    handoverFrom: row.handover_from,
    metrics: metricsState(counters(row.metric_counters)),
    lastActivity: activity(row.last_activity),
    pinned: row.pinned === 1,
    persistentWorker: row.persistent_worker === 1,
    autoResumeOnLimit: row.auto_resume_on_limit === 1,
    doneAt: row.done_at ?? null,
    doneBy: row.done_actor ?? null,
  };
}
