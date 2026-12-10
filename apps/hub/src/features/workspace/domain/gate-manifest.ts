/**
 * EPIC-P106 T106.41 / ADR-0051 §2: Entscheidung vor jeder Manifest-Ausführung.
 * Rein: braucht nur die Freigabe-Abfrage, keine DB.
 */
import type { WorkspaceManifest, WorkspaceSetupApproval } from "@ancientvoid/contracts";
import type { ResolvedManifest } from "./resolved-manifest.ts";

/** Schmale Abfrage — erfüllt von ManifestApprovalStore.isApproved. */
export interface ManifestApprovalLookup {
  isApproved(project: string, manifestHash: string): boolean;
}

/**
 * Die eine Entscheidung vor jeder Ausführung: ungültig, freizugeben oder
 * freigegeben. `approval_required` trägt genau den Payload, den ein Mensch
 * sieht (WorkspaceSetupApproval) — Projekt, Basis-SHA, Hash, geparstes
 * Manifest; nie Dateiinhalte (ADR-0051 §2).
 */
export type ManifestGate =
  | { ok: true; manifest: WorkspaceManifest; manifestHash: string }
  | { ok: false; kind: "invalid"; reason: string }
  | { ok: false; kind: "approval_required"; approval: WorkspaceSetupApproval };

export function gateManifest(
  resolved: ResolvedManifest,
  project: string,
  baseSha: string | null,
  approvals: ManifestApprovalLookup,
): ManifestGate {
  if (resolved.status === "none") return { ok: false, kind: "invalid", reason: "kein Manifest" };
  if (resolved.status === "invalid") return { ok: false, kind: "invalid", reason: resolved.reason };
  if (baseSha === null) return { ok: false, kind: "invalid", reason: "keine Basis-SHA" };
  if (approvals.isApproved(project, resolved.manifestHash)) {
    return { ok: true, manifest: resolved.manifest, manifestHash: resolved.manifestHash };
  }
  return {
    ok: false,
    kind: "approval_required",
    approval: { project, baseSha, manifestHash: resolved.manifestHash, manifest: resolved.manifest },
  };
}
