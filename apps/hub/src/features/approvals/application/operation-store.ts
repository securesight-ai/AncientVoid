import { secretGuard, type OperationKind, type OperationState, type PendingOperation } from "@ancientvoid/contracts";
import type { Hasher } from "./hasher.ts";
import type { OperationRecord, OperationRepository } from "./ports.ts";
import type { OperationsApi } from "./api.ts";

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

function toOperation(row: OperationRecord): PendingOperation {
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind as OperationKind,
    payload: JSON.parse(row.payload) as unknown,
    payloadHash: row.payloadHash,
    revision: row.revision,
    actor: row.actor,
    state: row.state as OperationState,
    outcome: row.outcome,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * T7.3: approval-gated actions that survive a hub crash. Every state change
 * is one conditional UPDATE — two callers can never both move the same
 * operation to `dispatching`, so an approval runs at most once.
 */
export class OperationStore implements OperationsApi {
  private readonly repo: OperationRepository;
  private readonly hasher: Hasher;
  /** BUG-0320: arguments as approved, for a provider that asks again — memory only. */
  private readonly unredacted = new Map<string, unknown>();

  constructor(repo: OperationRepository, hasher: Hasher) {
    this.repo = repo;
    this.hasher = hasher;
  }

  private payloadHash(payload: unknown): string {
    return this.hasher.sha256Hex(canonical(payload));
  }

  create(id: string, sessionId: string, kind: OperationKind, payload: unknown, revision: number, actor: string | null): PendingOperation {
    const now = new Date().toISOString();
    this.repo.insert({ id, sessionId, kind, payload: JSON.stringify(payload), payloadHash: this.payloadHash(payload), revision, actor, state: "pending", outcome: null, createdAt: now, updatedAt: now });
    return this.get(id)!;
  }

  get(id: string): PendingOperation | undefined {
    const row = this.repo.find(id);
    return row ? toOperation(row) : undefined;
  }

  /** `get`, with the arguments as approved even after the stored record was redacted. */
  exact(id: string): PendingOperation | undefined {
    const op = this.get(id);
    return op && this.unredacted.has(id) ? { ...op, payload: this.unredacted.get(id) } : op;
  }

  list(states: readonly OperationState[], sessionId?: string): PendingOperation[] {
    return this.repo.list(states, sessionId).map(toOperation);
  }

  /** Moves `id` to `to` only if it is in one of `from`. False: someone else
   * got there first (or the state never allowed it). */
  transition(id: string, from: readonly OperationState[], to: OperationState, outcome?: string): boolean {
    const moved = this.repo.transition(id, from, to, outcome ?? null, new Date().toISOString());
    // BUG-0320: the arguments had to stay exact until they ran; the record that remains must not keep secrets.
    if (moved && to !== "pending" && to !== "dispatching") this.redactStored(id);
    return moved;
  }

  private redactStored(id: string): void {
    const stored = this.repo.payload(id);
    if (stored === undefined) return;
    const payload = JSON.parse(stored) as unknown;
    const clean = JSON.stringify(secretGuard.redactValue(payload, { fromUser: true }));
    if (clean === stored) return;
    this.unredacted.set(id, payload);
    if (this.unredacted.size > 200) this.unredacted.delete(this.unredacted.keys().next().value as string);
    this.repo.replacePayload(id, clean);
  }

  /** T7.2: the human's answer, stored next to (not inside) the payload. */
  setResponse(id: string, response: unknown): void {
    this.repo.saveResponse(id, JSON.stringify(response));
  }

  response(id: string): unknown {
    const raw = this.repo.response(id);
    return raw ? (JSON.parse(raw) as unknown) : null;
  }

  /** T7.2: the request a provider already made for this tool call. */
  findToolRequest(sessionId: string, toolUseId: string): PendingOperation | undefined {
    const row = this.repo.findToolRequest(sessionId, toolUseId);
    return row ? toOperation(row) : undefined;
  }

  /** The arguments about to run are still the ones that were approved. */
  intact(op: PendingOperation): boolean {
    const now = this.payloadHash(op.payload);
    return now === op.payloadHash && (this.repo.approvedHash(op.id) ?? now) === now;
  }
}
