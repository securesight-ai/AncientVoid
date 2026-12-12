import { secretGuard, ToolAssessment, type ApprovalClass, type ApprovalRequest, type ApprovalStatus } from "@ancientvoid/contracts";
import { approvalsCryptoDefaults } from "./crypto-defaults.ts";
import type { Hasher } from "./hasher.ts";
import type { Ids } from "./ids.ts";
import type { ApprovalsDb } from "./ports.ts";
import type { DecideResult, ApprovalDecisionListener } from "./decision-types.ts";
import type { ApprovalsApi } from "./api.ts";

/**
 * T2.4 (EPIC-P2 §3/§4, ADR-0007): the approval class engine — signature,
 * timeout, reason-required validation. See ADR-0007 for why the `write`
 * signature is an HMAC over the caller's already-verified device token
 * rather than a bare boolean, and why `destructive` is refused outright
 * until T2.5 wires a real WebAuthn assertion in its place.
 */

const DEFAULT_TIMEOUT_MS = 60_000; // EPIC-P2 §5 AC-P2-6: "60 s konfigurierbar"

interface ApprovalRow {
  id: string;
  session_id: string;
  class: string;
  action: string;
  summary: string;
  created_at: string;
  timeout_at: string;
  status: string;
  reason_required: number;
  reason: string | null;
  decided_at: string | null;
  decided_by_label: string | null;
  signature: string | null;
  payload_hash?: string | null;
  assessment?: string | null;
}

function parseAssessment(raw: string | null | undefined): ToolAssessment | null {
  if (!raw) return null;
  const parsed = ToolAssessment.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

function rowToRequest(row: ApprovalRow): ApprovalRequest {
  return {
    id: row.id,
    sessionId: row.session_id,
    class: row.class as ApprovalClass,
    action: row.action,
    summary: row.summary,
    createdAt: row.created_at,
    timeoutAt: row.timeout_at,
    status: row.status as ApprovalStatus,
    reasonRequired: row.reason_required === 1,
    reason: row.reason,
    decidedAt: row.decided_at,
    decidedByLabel: row.decided_by_label,
    signature: row.signature,
    payloadHash: row.payload_hash ?? null,
    assessment: parseAssessment(row.assessment),
  };
}

/** EPIC-P101 T101.19: Rückweg sessions ← approvals (Abonnement statt Route-Callback). */
export class ApprovalService implements ApprovalsApi {
  private readonly db: ApprovalsDb;
  private readonly ids: Ids;
  private readonly hasher: Hasher;
  private readonly timeoutMs: number;
  private readonly decisionListeners: ApprovalDecisionListener[] = [];

  /**
   * `timeoutMs` bleibt zweites Argument (Regel-6: `new ApprovalService(db, timeoutMs)`).
   * Ids/Hasher optional — Defaults setzt die Feature-Tür (`index.ts`).
   */
  constructor(db: ApprovalsDb, timeoutMs: number = DEFAULT_TIMEOUT_MS, ids?: Ids, hasher?: Hasher) {
    const crypto = ids && hasher ? { ids, hasher } : approvalsCryptoDefaults();
    this.db = db;
    this.ids = ids ?? crypto.ids;
    this.hasher = hasher ?? crypto.hasher;
    this.timeoutMs = timeoutMs;
  }

  /** Composition abonniert; z. B. sessions.applyApprovedSteer. */
  onDecision(listener: ApprovalDecisionListener): () => void {
    this.decisionListeners.push(listener);
    return () => {
      const i = this.decisionListeners.indexOf(listener);
      if (i >= 0) this.decisionListeners.splice(i, 1);
    };
  }

  private lastDecisionEffects: Promise<void> = Promise.resolve();

  private emitDecision(request: ApprovalRequest, decidedByLabel: string): void {
    this.lastDecisionEffects = Promise.all(
      this.decisionListeners.map((listener) =>
        Promise.resolve()
          .then(() => listener(request, decidedByLabel))
          .catch(() => {
            /* Listener-Fehler loggt die Route / der Listener selbst. */
          }),
      ),
    ).then(() => undefined);
  }

  /** Route wartet nach decide() auf Abonnenten (z. B. applyApprovedSteer). */
  drainDecisionEffects(): Promise<void> {
    return this.lastDecisionEffects;
  }

  /**
   * `read`-class actions never call this — they're free (EPIC-P2 §3).
   * `destructive` always requires a reason regardless of `reasonRequired`
   * (EPIC-P2 §3 table); a `write` action can opt in per-call (e.g. a
   * budget increase) even though most writes don't need one.
   */
  create(
    sessionId: string,
    cls: Exclude<ApprovalClass, "read">,
    action: string,
    summary: string,
    reasonRequired = false,
    /** T7.2: tool requests wait longer than the 60 s for hub prompts. */
    timeoutMs: number = this.timeoutMs,
    /** T7.9: the gatekeeper's label for a tool request. */
    assessment: ToolAssessment | null = null,
  ): ApprovalRequest {
    const now = new Date();
    const row: ApprovalRow = {
      id: this.ids.newId(),
      session_id: sessionId,
      class: cls,
      action,
      summary: secretGuard.redact(summary),
      created_at: now.toISOString(),
      timeout_at: new Date(now.getTime() + timeoutMs).toISOString(),
      status: "pending",
      reason_required: cls === "destructive" || reasonRequired ? 1 : 0,
      reason: null,
      decided_at: null,
      decided_by_label: null,
      signature: null,
      assessment: assessment ? JSON.stringify(assessment) : null,
    };
    this.db
      .prepare(
        `INSERT INTO approvals (id, session_id, class, action, summary, created_at, timeout_at, status, reason_required, reason, decided_at, decided_by_label, signature, assessment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.session_id,
        row.class,
        row.action,
        row.summary,
        row.created_at,
        row.timeout_at,
        row.status,
        row.reason_required,
        row.reason,
        row.decided_at,
        row.decided_by_label,
        row.signature,
        row.assessment ?? null,
      );
    return rowToRequest(row);
  }

  /** Fail-closed timeout: reads never return a stale "pending" past its
   * deadline — the transition to `timed_out` is applied (and persisted)
   * before the value is ever handed back, not left for a caller to notice. */
  private resolveIfExpired(row: ApprovalRow): ApprovalRow {
    if (row.status !== "pending") return row;
    if (new Date(row.timeout_at).getTime() > Date.now()) return row;
    this.db
      .prepare("UPDATE approvals SET status = 'timed_out', decided_at = ? WHERE id = ?")
      .run(new Date().toISOString(), row.id);
    return { ...row, status: "timed_out", decided_at: new Date().toISOString() };
  }

  get(id: string): ApprovalRequest | undefined {
    const row = this.db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as unknown as ApprovalRow | undefined;
    if (!row) return undefined;
    return rowToRequest(this.resolveIfExpired(row));
  }

  list(status?: ApprovalStatus): ApprovalRequest[] {
    const rows = (
      status
        ? (this.db.prepare("SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC").all(status) as unknown as ApprovalRow[])
        : (this.db.prepare("SELECT * FROM approvals ORDER BY created_at DESC").all() as unknown as ApprovalRow[])
    ).map((r) => this.resolveIfExpired(r));
    return rows.map(rowToRequest);
  }

  /** Optional periodic hygiene (see ADR-0007) — the lazy check in
   * get()/list() already makes "pending past its deadline" unobservable,
   * this just avoids a request that's never read again sitting stale in
   * the table forever. */
  sweepExpired(): number {
    const pending = this.db.prepare("SELECT * FROM approvals WHERE status = 'pending'").all() as unknown as ApprovalRow[];
    let swept = 0;
    for (const row of pending) {
      const resolved = this.resolveIfExpired(row);
      if (resolved.status === "timed_out") swept++;
    }
    return swept;
  }

  /** T7.3: the signature also covers the hash of the released arguments —
   * a later change to them no longer matches the decision. */
  private static canonicalPayload(id: string, sessionId: string, decision: string, reason: string | null, decidedAt: string, payloadHash: string | null): string {
    return JSON.stringify({ id, sessionId, decision, reason, decidedAt, ...(payloadHash ? { payloadHash } : {}) });
  }

  /**
   * The `write`-class decision path (ADR-0007). `rawDeviceToken` is the
   * caller's already-auth-verified bearer token — never persisted, used
   * only as HMAC key material for this one call. `destructive` is
   * refused outright here: decideBiometric() (T2.5) is the only path
   * that can ever approve one, and only after a real, already-verified
   * WebAuthn assertion — never this weaker bearer-token HMAC.
   */
  decide(
    id: string,
    decision: "approve" | "reject",
    rawDeviceToken: string,
    deviceLabel: string,
    reason?: string,
  ): DecideResult {
    const current = this.get(id); // applies the fail-closed timeout check first
    if (!current) return { ok: false, detail: "unknown approval" };
    if (current.status !== "pending") {
      return { ok: false, detail: `already ${current.status}`, request: current };
    }
    if (current.class === "destructive") {
      return { ok: false, detail: "destructive approvals require WebAuthn (T2.5) — not yet wired", request: current };
    }
    if (decision === "approve" && current.reasonRequired && !reason?.trim()) {
      return { ok: false, detail: "reason required for this approval", request: current };
    }
    const decidedAt = new Date().toISOString();
    const status: ApprovalStatus = decision === "approve" ? "approved" : "rejected";
    const finalReason = reason?.trim() ? reason.trim() : null;
    const signature = this.hasher.hmacSha256Hex(
      rawDeviceToken,
      ApprovalService.canonicalPayload(id, current.sessionId, decision, finalReason, decidedAt, current.payloadHash ?? null),
    );
    this.db
      .prepare(
        "UPDATE approvals SET status = ?, reason = ?, decided_at = ?, decided_by_label = ?, signature = ? WHERE id = ?",
      )
      .run(status, finalReason, decidedAt, deviceLabel, signature, id);
    const request = this.get(id)!;
    this.emitDecision(request, deviceLabel);
    return { ok: true, request };
  }

  /**
   * T2.5: the ONLY path that can approve/reject a `destructive` request.
   * `verifiedAssertionFingerprint` must already be the output of a real,
   * successfully verified WebAuthn assertion (apps/hub/src/
   * webauthn.ts) — this method does no cryptographic verification itself,
   * it only refuses to run against the wrong class and records what was
   * already proven. Reason is always required for destructive (set at
   * create() time), enforced the same way as the write path.
   */
  decideBiometric(
    id: string,
    decision: "approve" | "reject",
    verifiedAssertionFingerprint: string,
    deviceLabel: string,
    reason?: string,
  ): DecideResult {
    const current = this.get(id);
    if (!current) return { ok: false, detail: "unknown approval" };
    if (current.status !== "pending") {
      return { ok: false, detail: `already ${current.status}`, request: current };
    }
    if (current.class !== "destructive") {
      return { ok: false, detail: "decideBiometric() is only for destructive approvals — use decide()", request: current };
    }
    if (decision === "approve" && current.reasonRequired && !reason?.trim()) {
      return { ok: false, detail: "reason required for this approval", request: current };
    }
    const decidedAt = new Date().toISOString();
    const status: ApprovalStatus = decision === "approve" ? "approved" : "rejected";
    const finalReason = reason?.trim() ? reason.trim() : null;
    this.db
      .prepare(
        "UPDATE approvals SET status = ?, reason = ?, decided_at = ?, decided_by_label = ?, signature = ? WHERE id = ?",
      )
      .run(status, finalReason, decidedAt, deviceLabel, verifiedAssertionFingerprint, id);
    const request = this.get(id)!;
    this.emitDecision(request, deviceLabel);
    return { ok: true, request };
  }
}
