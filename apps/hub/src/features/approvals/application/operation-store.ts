import { secretGuard, type OperationKind, type OperationState, type PendingOperation } from "@ancientvoid/contracts";
import { approvalsCryptoDefaults } from "./crypto-defaults.ts";
import type { Hasher } from "./hasher.ts";
import type { ApprovalsDb } from "./ports.ts";
import type { OperationsApi } from "./api.ts";

interface OperationRow {
  id: string;
  session_id: string;
  kind: string;
  payload: string;
  payload_hash: string;
  revision: number;
  actor: string | null;
  state: string;
  outcome: string | null;
  created_at: string;
  updated_at: string;
}

/** Keys sorted, so the same arguments always give the same hash. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function toOperation(row: OperationRow): PendingOperation {
  return {
    id: row.id,
    sessionId: row.session_id,
    kind: row.kind as OperationKind,
    payload: JSON.parse(row.payload) as unknown,
    payloadHash: row.payload_hash,
    revision: row.revision,
    actor: row.actor,
    state: row.state as OperationState,
    outcome: row.outcome,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * T7.3: approval-gated actions that survive a hub crash. Every state change
 * is one conditional UPDATE — two callers can never both move the same
 * operation to `dispatching`, so an approval runs at most once.
 */
export class OperationStore implements OperationsApi {
  private readonly db: ApprovalsDb;
  private readonly hasher: Hasher;
  /** BUG-0320: arguments as approved, for a provider that asks again — memory only. */
  private readonly unredacted = new Map<string, unknown>();

  /** Hasher optional — Default setzt die Feature-Tür (`index.ts`), analog ApprovalService. */
  constructor(db: ApprovalsDb, hasher?: Hasher) {
    this.db = db;
    this.hasher = hasher ?? approvalsCryptoDefaults().hasher;
  }

  private payloadHash(payload: unknown): string {
    return this.hasher.sha256Hex(canonical(payload));
  }

  create(id: string, sessionId: string, kind: OperationKind, payload: unknown, revision: number, actor: string | null): PendingOperation {
    const now = new Date().toISOString();
    const hash = this.payloadHash(payload);
    this.db
      .prepare(
        `INSERT INTO operations (id, session_id, kind, payload, payload_hash, revision, actor, state, outcome, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)`,
      )
      .run(id, sessionId, kind, JSON.stringify(payload), hash, revision, actor, now, now);
    this.db.prepare("UPDATE approvals SET payload_hash = ? WHERE id = ?").run(hash, id);
    return this.get(id)!;
  }

  get(id: string): PendingOperation | undefined {
    const row = this.db.prepare("SELECT * FROM operations WHERE id = ?").get(id) as unknown as OperationRow | undefined;
    return row ? toOperation(row) : undefined;
  }

  /** `get`, with the arguments as approved even after the stored record was redacted. */
  exact(id: string): PendingOperation | undefined {
    const op = this.get(id);
    return op && this.unredacted.has(id) ? { ...op, payload: this.unredacted.get(id) } : op;
  }

  list(states: readonly OperationState[], sessionId?: string): PendingOperation[] {
    // Only literal placeholders belong in SQL. Bind all states separately.
    const marks = states.map(() => "?").join(",");
    const rows = (
      sessionId
        ? this.db.prepare(`SELECT * FROM operations WHERE state IN (${marks}) AND session_id = ? ORDER BY created_at`).all(...states, sessionId)
        : this.db.prepare(`SELECT * FROM operations WHERE state IN (${marks}) ORDER BY created_at`).all(...states)
    ) as unknown as OperationRow[];
    return rows.map(toOperation);
  }

  /** Moves `id` to `to` only if it is in one of `from`. False: someone else
   * got there first (or the state never allowed it). */
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean {
    // Same placeholder-only rule as list(); state values are bound below.
    const marks = from.map(() => "?").join(",");
    const res = this.db
      .prepare(`UPDATE operations SET state = ?, outcome = COALESCE(?, outcome), updated_at = ? WHERE id = ? AND state IN (${marks})`)
      .run(to, outcome ?? null, new Date().toISOString(), id, ...from);
    const moved = Number(res.changes) === 1;
    // BUG-0320: the arguments had to stay exact until they ran; the record that remains must not keep secrets.
    if (moved && to !== "pending" && to !== "dispatching") this.redactStored(id);
    return moved;
  }

  private redactStored(id: string): void {
    const row = this.db.prepare("SELECT payload FROM operations WHERE id = ?").get(id) as { payload: string };
    const payload = JSON.parse(row.payload) as unknown;
    const clean = JSON.stringify(secretGuard.redactValue(payload, { fromUser: true }));
    if (clean === row.payload) return;
    this.unredacted.set(id, payload);
    if (this.unredacted.size > 200) this.unredacted.delete(this.unredacted.keys().next().value as string);
    this.db.prepare("UPDATE operations SET payload = ? WHERE id = ?").run(clean, id);
  }

  /** T7.2: the human's answer, stored next to (not inside) the payload. */
  setResponse(id: string, response: unknown): void {
    this.db.prepare("UPDATE operations SET response = ? WHERE id = ?").run(JSON.stringify(response), id);
  }

  response(id: string): unknown {
    const row = this.db.prepare("SELECT response FROM operations WHERE id = ?").get(id) as { response: string | null } | undefined;
    return row?.response ? (JSON.parse(row.response) as unknown) : null;
  }

  /** T7.2: the request a provider already made for this tool call. */
  findToolRequest(sessionId: string, toolUseId: string): PendingOperation | undefined {
    const row = this.db
      .prepare("SELECT * FROM operations WHERE session_id = ? AND kind = 'tool.permission' AND json_extract(payload, '$.toolUseId') = ?")
      .get(sessionId, toolUseId) as unknown as OperationRow | undefined;
    return row ? toOperation(row) : undefined;
  }

  /** The arguments about to run are still the ones that were approved. */
  intact(op: PendingOperation): boolean {
    const approved = this.db.prepare("SELECT payload_hash FROM approvals WHERE id = ?").get(op.id) as { payload_hash: string | null } | undefined;
    const now = this.payloadHash(op.payload);
    return now === op.payloadHash && (approved?.payload_hash ?? now) === now;
  }
}
