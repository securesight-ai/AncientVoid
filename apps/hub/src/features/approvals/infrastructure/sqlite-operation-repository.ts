import type { OperationRecord, OperationRepository, ApprovalsDb } from "../application/ports.ts";

interface OperationRow {
  id: string;
  session_id: string;
  kind: OperationRecord["kind"];
  payload: string;
  payload_hash: string;
  revision: number;
  actor: string | null;
  state: OperationRecord["state"];
  outcome: string | null;
  created_at: string;
  updated_at: string;
}

const toRecord = (row: OperationRow): OperationRecord => ({
  id: row.id,
  sessionId: row.session_id,
  kind: row.kind,
  payload: row.payload,
  payloadHash: row.payload_hash,
  revision: row.revision,
  actor: row.actor,
  state: row.state,
  outcome: row.outcome,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createSqliteOperationRepository(db: ApprovalsDb): OperationRepository {
  return {
    insert(r) {
      db.prepare(
        `INSERT INTO operations (id, session_id, kind, payload, payload_hash, revision, actor, state, outcome, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)`,
      ).run(r.id, r.sessionId, r.kind, r.payload, r.payloadHash, r.revision, r.actor, r.createdAt, r.updatedAt);
      db.prepare("UPDATE approvals SET payload_hash = ? WHERE id = ?").run(r.payloadHash, r.id);
    },
    find(id) {
      const row = db.prepare("SELECT * FROM operations WHERE id = ?").get(id) as OperationRow | undefined;
      return row && toRecord(row);
    },
    list(states, sessionId) {
      // Only literal placeholders belong in SQL. Bind all states separately.
      const marks = states.map(() => "?").join(",");
      const rows = (
        sessionId
          ? db.prepare(`SELECT * FROM operations WHERE state IN (${marks}) AND session_id = ? ORDER BY created_at`).all(...states, sessionId)
          : db.prepare(`SELECT * FROM operations WHERE state IN (${marks}) ORDER BY created_at`).all(...states)
      ) as OperationRow[];
      return rows.map(toRecord);
    },
    transition(id, from, to, outcome, at) {
      const marks = from.map(() => "?").join(",");
      const res = db
        .prepare(`UPDATE operations SET state = ?, outcome = COALESCE(?, outcome), updated_at = ? WHERE id = ? AND state IN (${marks})`)
        .run(to, outcome, at, id, ...from);
      return Number(res.changes) === 1;
    },
    payload(id) {
      return (db.prepare("SELECT payload FROM operations WHERE id = ?").get(id) as { payload: string } | undefined)?.payload;
    },
    replacePayload(id, payload) {
      db.prepare("UPDATE operations SET payload = ? WHERE id = ?").run(payload, id);
    },
    saveResponse(id, response) {
      db.prepare("UPDATE operations SET response = ? WHERE id = ?").run(response, id);
    },
    response(id) {
      return (db.prepare("SELECT response FROM operations WHERE id = ?").get(id) as { response: string | null } | undefined)?.response ?? null;
    },
    findToolRequest(sessionId, toolUseId) {
      const row = db
        .prepare("SELECT * FROM operations WHERE session_id = ? AND kind = 'tool.permission' AND json_extract(payload, '$.toolUseId') = ?")
        .get(sessionId, toolUseId) as OperationRow | undefined;
      return row && toRecord(row);
    },
    approvedHash(id) {
      const row = db.prepare("SELECT payload_hash FROM approvals WHERE id = ?").get(id) as { payload_hash: string | null } | undefined;
      return row === undefined ? undefined : row.payload_hash;
    },
  };
}
