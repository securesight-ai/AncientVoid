import type { ApprovalDecisionWrite, ApprovalRecord, ApprovalRepository, ApprovalsDb } from "../application/ports.ts";

interface ApprovalRow {
  id: string;
  session_id: string;
  class: ApprovalRecord["class"];
  action: string;
  summary: string;
  created_at: string;
  timeout_at: string;
  status: ApprovalRecord["status"];
  reason_required: number;
  reason: string | null;
  decided_at: string | null;
  decided_by_label: string | null;
  signature: string | null;
  payload_hash?: string | null;
  assessment?: string | null;
}

const toRecord = (row: ApprovalRow): ApprovalRecord => ({
  id: row.id,
  sessionId: row.session_id,
  class: row.class,
  action: row.action,
  summary: row.summary,
  createdAt: row.created_at,
  timeoutAt: row.timeout_at,
  status: row.status,
  reasonRequired: row.reason_required === 1,
  reason: row.reason,
  decidedAt: row.decided_at,
  decidedByLabel: row.decided_by_label,
  signature: row.signature,
  payloadHash: row.payload_hash ?? null,
  assessment: row.assessment ?? null,
});

export function createSqliteApprovalRepository(db: ApprovalsDb): ApprovalRepository {
  return {
    insert(r: ApprovalRecord) {
      db.prepare(
        `INSERT INTO approvals (id, session_id, class, action, summary, created_at, timeout_at, status, reason_required, reason, decided_at, decided_by_label, signature, assessment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(r.id, r.sessionId, r.class, r.action, r.summary, r.createdAt, r.timeoutAt, r.status, r.reasonRequired ? 1 : 0, r.reason, r.decidedAt, r.decidedByLabel, r.signature, r.assessment);
    },
    find(id) {
      const row = db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as ApprovalRow | undefined;
      return row && toRecord(row);
    },
    list(status) {
      const rows = status
        ? (db.prepare("SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC").all(status) as ApprovalRow[])
        : (db.prepare("SELECT * FROM approvals ORDER BY created_at DESC").all() as ApprovalRow[]);
      return rows.map(toRecord);
    },
    pending() {
      return (db.prepare("SELECT * FROM approvals WHERE status = 'pending'").all() as ApprovalRow[]).map(toRecord);
    },
    markTimedOut(id, at) {
      db.prepare("UPDATE approvals SET status = 'timed_out', decided_at = ? WHERE id = ?").run(at, id);
    },
    decide(id, d: ApprovalDecisionWrite) {
      db.prepare("UPDATE approvals SET status = ?, reason = ?, decided_at = ?, decided_by_label = ?, signature = ? WHERE id = ?").run(d.status, d.reason, d.decidedAt, d.decidedByLabel, d.signature, id);
    },
  };
}
