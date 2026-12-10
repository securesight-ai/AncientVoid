import type { ProvenanceValidationCode } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.13a / P106 T106.53: Abbildung Provenance → ReleaseGate (rein).
 */

/** Mappt Validierungscode auf ReleaseGate-Codes. */
export function provenanceValidationToReleaseCode(
  code: ProvenanceValidationCode,
):
  | "ok"
  | "provenance_required_missing"
  | "provenance_forged"
  | "provenance_stale"
  | "provenance_quarantined"
  | "sync_policy_violation" {
  switch (code) {
    case "ok":
      return "ok";
    case "capture_required_missing":
    case "checkpoint_missing":
      return "provenance_required_missing";
    case "forged_ids":
    case "schema_invalid":
    case "profile_downgrade":
      return "provenance_forged";
    case "stale_revision":
    case "stale_sha":
    case "stale_contract":
      return "provenance_stale";
    case "quarantined":
      return "provenance_quarantined";
    case "sync_policy_violation":
      return "sync_policy_violation";
  }
}
