/**
 * EPIC-P112 T112.125 — hier und nur hier liegt das SQL der Workspace-Ablagen
 * (Checkout-Leases, Hash-Freigaben, Setup-Journal, Dienstzeilen).
 */
import type {
  CheckoutLeaseRepository,
  JournalRow,
  ManifestApprovalRecord,
  ManifestApprovalRepository,
  ServiceRow,
  ServiceRowRepository,
  WorkspaceDb,
  WorkspaceJournalRepository,
} from "../application/ports.ts";

export function createSqliteCheckoutLeases(db: WorkspaceDb): CheckoutLeaseRepository {
  return {
    find(checkoutId) {
      const row = db.prepare("SELECT * FROM checkout_leases WHERE checkout_id = ?").get(checkoutId) as
        | { checkout_id: string; session_id: string; generation: number; acquired_at: string }
        | undefined;
      return row ? { checkoutId: row.checkout_id, sessionId: row.session_id, generation: row.generation, acquiredAt: row.acquired_at } : null;
    },
    upsert(row) {
      db.prepare(
        `INSERT INTO checkout_leases (checkout_id, session_id, generation, acquired_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(checkout_id) DO UPDATE SET session_id = excluded.session_id, generation = excluded.generation, acquired_at = excluded.acquired_at`,
      ).run(row.checkoutId, row.sessionId, row.generation, row.acquiredAt);
    },
    releaseSession(sessionId) {
      db.prepare("UPDATE checkout_leases SET session_id = '' WHERE session_id = ?").run(sessionId);
      db.prepare("DELETE FROM checkout_tenants WHERE session_id = ?").run(sessionId);
    },
    tenantsOf(checkoutId, exceptSessionId) {
      const rows = db
        .prepare("SELECT session_id FROM checkout_tenants WHERE checkout_id = ? AND session_id <> ?")
        .all(checkoutId, exceptSessionId) as { session_id: string }[];
      return rows.map((r) => r.session_id);
    },
    addTenant(checkoutId, sessionId, acquiredAt) {
      db.prepare("INSERT INTO checkout_tenants (checkout_id, session_id, acquired_at) VALUES (?, ?, ?) ON CONFLICT(checkout_id, session_id) DO NOTHING").run(
        checkoutId,
        sessionId,
        acquiredAt,
      );
    },
    isTenant(checkoutId, sessionId) {
      return db.prepare("SELECT 1 AS hit FROM checkout_tenants WHERE checkout_id = ? AND session_id = ?").get(checkoutId, sessionId) !== undefined;
    },
  };
}

export function createSqliteManifestApprovals(db: WorkspaceDb): ManifestApprovalRepository {
  return {
    isApproved(project, manifestHash) {
      return db.prepare("SELECT 1 FROM workspace_manifest_approvals WHERE project = ? AND manifest_hash = ?").get(project, manifestHash) !== undefined;
    },
    upsert(record) {
      db.prepare(
        `INSERT INTO workspace_manifest_approvals (project, manifest_hash, base_sha, approved_by, approved_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(project, manifest_hash) DO UPDATE SET base_sha = excluded.base_sha, approved_by = excluded.approved_by, approved_at = excluded.approved_at`,
      ).run(record.project, record.manifestHash, record.baseSha, record.approvedBy, record.approvedAt);
    },
    list(project) {
      const rows = db
        .prepare(
          "SELECT project, manifest_hash, base_sha, approved_by, approved_at FROM workspace_manifest_approvals WHERE project = ? ORDER BY approved_at DESC",
        )
        .all(project) as unknown as { project: string; manifest_hash: string; base_sha: string; approved_by: string; approved_at: string }[];
      return rows.map(
        (row): ManifestApprovalRecord => ({
          project: row.project,
          manifestHash: row.manifest_hash,
          baseSha: row.base_sha,
          approvedBy: row.approved_by,
          approvedAt: row.approved_at,
        }),
      );
    },
  };
}

export function createSqliteWorkspaceJournal(db: WorkspaceDb): WorkspaceJournalRepository {
  return {
    insertDispatching(row) {
      db.prepare(
        "INSERT INTO workspace_operations (id, session_id, kind, state, manifest_hash, actor, created_at, updated_at) VALUES (?, ?, ?, 'dispatching', ?, ?, ?, ?)",
      ).run(row.id, row.sessionId, row.kind, row.manifestHash, row.actor, row.at, row.at);
    },
    mark(id, state, step, at) {
      db.prepare("UPDATE workspace_operations SET state = ?, step = ?, updated_at = ? WHERE id = ?").run(state, step, at, id);
    },
    dispatching(sessionId) {
      return db.prepare("SELECT * FROM workspace_operations WHERE session_id = ? AND state = 'dispatching'").all(sessionId) as unknown as JournalRow[];
    },
    markUncertain(id, at) {
      db.prepare("UPDATE workspace_operations SET state = 'uncertain', updated_at = ? WHERE id = ? AND state = 'dispatching'").run(at, id);
    },
    list(sessionId) {
      return db.prepare("SELECT * FROM workspace_operations WHERE session_id = ? ORDER BY created_at").all(sessionId) as unknown as JournalRow[];
    },
  };
}

export function createSqliteServiceRows(db: WorkspaceDb): ServiceRowRepository {
  return {
    list(sessionId) {
      return db.prepare("SELECT * FROM workspace_services WHERE session_id = ? ORDER BY service_id").all(sessionId) as unknown as ServiceRow[];
    },
    persist(row) {
      db.prepare(
        `INSERT INTO workspace_services (session_id, service_id, pid, argv, port, readiness_path, state, started_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, service_id) DO UPDATE SET pid = excluded.pid, argv = excluded.argv, port = excluded.port, readiness_path = excluded.readiness_path, state = excluded.state, updated_at = excluded.updated_at`,
      ).run(row.sessionId, row.serviceId, row.pid, row.argv, row.port, row.readinessPath, row.state, row.at, row.at);
    },
    setState(sessionId, serviceId, state, at) {
      db.prepare("UPDATE workspace_services SET state = ?, updated_at = ? WHERE session_id = ? AND service_id = ?").run(state, at, sessionId, serviceId);
    },
  };
}
