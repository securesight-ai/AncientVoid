/**
 * EPIC-P96 T96.13b / P112 T112.54: Session-/Checkpoint-Binding.
 */
import {
  CheckpointBinding,
  FABRIC_SCHEMA_VERSION,
  SessionCaptureBinding,
  SessionCaptureVerdict,
  type CheckpointBinding as CheckpointBindingT,
  type SessionCaptureBinding as SessionCaptureBindingT,
  type SessionCaptureVerdict as SessionCaptureVerdictT,
} from "@ancientvoid/contracts";
import {
  QUALIFIED_HARNESS_CANDIDATES,
  type BindCheckpointInput,
  type BindSessionCaptureInput,
} from "./harness-hooks-types.ts";

export function sessionCaptureVerdict(partial: {
  ok: boolean;
  code: SessionCaptureVerdictT["code"];
  detail: string;
  recoverySuggested?: boolean;
  bindingId?: string | null;
}): SessionCaptureVerdictT {
  return SessionCaptureVerdict.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    recoverySuggested: false,
    bindingId: null,
    ...partial,
  });
}

function slugId(prefix: string, key: string): string {
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${prefix}-${slug || "x"}`;
}

/** Session dem Attempt zuordnen; parallele Worker vermischen nichts (AC-P96-12). */
export function bindSessionCapture(
  input: BindSessionCaptureInput,
):
  | { ok: true; binding: SessionCaptureBindingT; verdict: SessionCaptureVerdictT }
  | { ok: false; verdict: SessionCaptureVerdictT } {
  if (!QUALIFIED_HARNESS_CANDIDATES.has(input.harness)) {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: "unqualified_harness",
        detail: `Harness ${input.harness} nicht in Kandidatenliste`,
      }),
    };
  }

  if (
    input.leaseId !== input.expectedLeaseId ||
    input.fencingToken !== input.expectedFencingToken
  ) {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: input.leaseId !== input.expectedLeaseId ? "lease_mismatch" : "fencing_stale",
        detail: "Lease/Fencing passt nicht zum Attempt — Capture abgewiesen",
      }),
    };
  }

  const existing = input.existing ?? [];
  for (const other of existing) {
    if (other.sessionId === input.sessionId && other.attemptId !== input.attemptId) {
      return {
        ok: false,
        verdict: sessionCaptureVerdict({
          ok: false,
          code: "session_conflict",
          detail: `Session ${input.sessionId} schon Attempt ${other.attemptId} zugeordnet`,
        }),
      };
    }
    if (
      other.attemptId === input.attemptId &&
      other.sessionId !== input.sessionId &&
      other.workspaceId === input.workspaceId
    ) {
      return {
        ok: false,
        verdict: sessionCaptureVerdict({
          ok: false,
          code: "attempt_mismatch",
          detail: `Attempt ${input.attemptId} hat bereits Session ${other.sessionId}`,
        }),
      };
    }
    if (
      other.workspaceId === input.workspaceId &&
      other.attemptId !== input.attemptId
    ) {
      return {
        ok: false,
        verdict: sessionCaptureVerdict({
          ok: false,
          code: "workspace_conflict",
          detail: `Workspace ${input.workspaceId} von Attempt ${other.attemptId} belegt`,
        }),
      };
    }
  }

  const binding = SessionCaptureBinding.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    bindingId: input.bindingId ?? slugId("scb", `${input.attemptId}-${input.sessionId}`),
    projectId: input.projectId,
    factoryId: input.factoryId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    sessionId: input.sessionId,
    harness: input.harness,
    workspaceId: input.workspaceId,
    leaseId: input.leaseId,
    fencingToken: input.fencingToken,
    capturedAt: input.capturedAt,
  });

  return {
    ok: true,
    binding,
    verdict: sessionCaptureVerdict({
      ok: true,
      code: "ok",
      detail: "Session-Capture gebunden",
      bindingId: binding.bindingId,
    }),
  };
}

/** Checkpoint nur an Session des gleichen Attempts (kein Cross-Worker). */
export function bindCheckpoint(
  input: BindCheckpointInput,
):
  | { ok: true; binding: CheckpointBindingT; verdict: SessionCaptureVerdictT }
  | { ok: false; verdict: SessionCaptureVerdictT } {
  const sessionOk = input.sessionBindings.some(
    (b) =>
      b.sessionId === input.sessionId &&
      b.attemptId === input.attemptId &&
      b.taskId === input.taskId &&
      b.projectId === input.projectId,
  );
  if (!sessionOk) {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: "checkpoint_foreign_session",
        detail: "Checkpoint-Session gehört nicht zu diesem Attempt (Q24)",
      }),
    };
  }

  if (!input.resolved) {
    return {
      ok: false,
      verdict: sessionCaptureVerdict({
        ok: false,
        code: "checkpoint_unresolved",
        detail: "Checkpoint nicht aufgelöst — Trailer allein reicht nicht",
      }),
    };
  }

  for (const other of input.existingCheckpoints ?? []) {
    if (
      other.checkpointId === input.checkpointId &&
      (other.attemptId !== input.attemptId || other.sessionId !== input.sessionId)
    ) {
      return {
        ok: false,
        verdict: sessionCaptureVerdict({
          ok: false,
          code: "session_conflict",
          detail: `Checkpoint ${input.checkpointId} schon Attempt ${other.attemptId} zugeordnet`,
        }),
      };
    }
  }

  const binding = CheckpointBinding.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    bindingId:
      input.bindingId ?? slugId("ckb", `${input.attemptId}-${input.checkpointId}`),
    projectId: input.projectId,
    taskId: input.taskId,
    attemptId: input.attemptId,
    sessionId: input.sessionId,
    checkpointId: input.checkpointId,
    checkpointObjectRef: input.checkpointObjectRef ?? null,
    candidateSha: input.candidateSha ?? null,
    resolved: true,
    boundAt: input.boundAt,
  });

  return {
    ok: true,
    binding,
    verdict: sessionCaptureVerdict({
      ok: true,
      code: "ok",
      detail: "Checkpoint gebunden",
      bindingId: binding.bindingId,
    }),
  };
}

