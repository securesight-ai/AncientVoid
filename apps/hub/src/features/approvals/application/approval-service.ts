import { secretGuard, ToolAssessment, type ApprovalClass, type ApprovalRequest, type ApprovalStatus } from "@ancientvoid/contracts";
import type { Hasher } from "./hasher.ts";
import type { Ids } from "./ids.ts";
import type { ApprovalRecord, ApprovalRepository } from "./ports.ts";
import type { DecideOptions, DecideResult, ApprovalDecisionListener } from "./decision-types.ts";
import type { ApprovalsApi } from "./api.ts";

/**
 * T2.4 (EPIC-P2 §3/§4, ADR-0007): the approval class engine — signature,
 * timeout, reason-required validation. See ADR-0007 for why the `write`
 * signature is an HMAC over the caller's already-verified device token
 * rather than a bare boolean, and why approving a `destructive` request
 * stays with the passkey path — except where the route confirms that no
 * passkey is registered (ADR-0007 Nachtrag, BUG-0483).
 */

const DEFAULT_TIMEOUT_MS = 60_000; // EPIC-P2 §5 AC-P2-6: "60 s konfigurierbar"

function parseAssessment(raw: string | null | undefined): ToolAssessment | null {
  if (!raw) return null;
  const parsed = ToolAssessment.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

function rowToRequest(row: ApprovalRecord): ApprovalRequest {
  return {
    id: row.id,
    sessionId: row.sessionId,
    class: row.class as ApprovalClass,
    action: row.action,
    summary: row.summary,
    createdAt: row.createdAt,
    timeoutAt: row.timeoutAt,
    status: row.status as ApprovalStatus,
    reasonRequired: row.reasonRequired,
    reason: row.reason,
    decidedAt: row.decidedAt,
    decidedByLabel: row.decidedByLabel,
    signature: row.signature,
    payloadHash: row.payloadHash,
    assessment: parseAssessment(row.assessment),
  };
}

/** EPIC-P101 T101.19: Rückweg sessions ← approvals (Abonnement statt Route-Callback). */
export class ApprovalService implements ApprovalsApi {
  private readonly repo: ApprovalRepository;
  private readonly ids: Ids;
  private readonly hasher: Hasher;
  private readonly timeoutMs: number;
  private readonly decisionListeners: ApprovalDecisionListener[] = [];

  constructor(repo: ApprovalRepository, timeoutMs: number = DEFAULT_TIMEOUT_MS, ids: Ids, hasher: Hasher) {
    this.repo = repo;
    this.ids = ids;
    this.hasher = hasher;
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
    const row: ApprovalRecord = {
      id: this.ids.newId(),
      sessionId,
      class: cls,
      action,
      summary: secretGuard.redact(summary),
      createdAt: now.toISOString(),
      timeoutAt: new Date(now.getTime() + timeoutMs).toISOString(),
      status: "pending",
      reasonRequired: cls === "destructive" || reasonRequired,
      reason: null,
      decidedAt: null,
      decidedByLabel: null,
      signature: null,
      payloadHash: null,
      assessment: assessment ? JSON.stringify(assessment) : null,
    };
    this.repo.insert(row);
    return rowToRequest(row);
  }

  /** Fail-closed timeout: reads never return a stale "pending" past its
   * deadline — the transition to `timed_out` is applied (and persisted)
   * before the value is ever handed back, not left for a caller to notice. */
  private resolveIfExpired(row: ApprovalRecord): ApprovalRecord {
    if (row.status !== "pending") return row;
    if (new Date(row.timeoutAt).getTime() > Date.now()) return row;
    const at = new Date().toISOString();
    this.repo.markTimedOut(row.id, at);
    return { ...row, status: "timed_out", decidedAt: at };
  }

  get(id: string): ApprovalRequest | undefined {
    const row = this.repo.find(id);
    return row && rowToRequest(this.resolveIfExpired(row));
  }

  list(status?: ApprovalStatus): ApprovalRequest[] {
    return this.repo.list(status).map((r) => rowToRequest(this.resolveIfExpired(r)));
  }

  /** Optional periodic hygiene (see ADR-0007) — the lazy check in
   * get()/list() already makes "pending past its deadline" unobservable,
   * this just avoids a request that's never read again sitting stale in
   * the table forever. */
  sweepExpired(): number {
    const pending = this.repo.pending();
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
   * The device-token decision path (ADR-0007). `rawDeviceToken` is the
   * caller's already-auth-verified bearer token — never persisted, used
   * only as HMAC key material for this one call. Rejecting is always
   * possible here: nothing runs, it only ends the wait (ADR-0007
   * Nachtrag). Approving a `destructive` request belongs to
   * decideBiometric() (T2.5) — unless the route passes `withoutPasskey`
   * because none is registered for this device and address (BUG-0483).
   */
  decide(
    id: string,
    decision: "approve" | "reject",
    rawDeviceToken: string,
    deviceLabel: string,
    reason?: string,
    options: DecideOptions = {},
  ): DecideResult {
    const current = this.get(id); // applies the fail-closed timeout check first
    if (!current) return { ok: false, detail: "unknown approval" };
    if (current.status !== "pending") {
      return { ok: false, detail: `already ${current.status}`, request: current };
    }
    if (current.class === "destructive" && decision === "approve" && !options.withoutPasskey) {
      return {
        ok: false,
        detail: "destructive approvals require WebAuthn (ADR-0007) — approve with a passkey, or explicitly without one when none is registered",
        request: current,
      };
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
    this.repo.decide(id, { status, reason: finalReason, decidedAt, decidedByLabel: deviceLabel, signature });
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
    this.repo.decide(id, { status, reason: finalReason, decidedAt, decidedByLabel: deviceLabel, signature: verifiedAssertionFingerprint });
    const request = this.get(id)!;
    this.emitDecision(request, deviceLabel);
    return { ok: true, request };
  }
}
