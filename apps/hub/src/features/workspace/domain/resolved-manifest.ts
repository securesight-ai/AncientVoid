/**
 * EPIC-P106 T106.41 / ADR-0051 §2: Ergebnis der Manifest-Auflösung (reine Form).
 */
import type { WorkspaceManifest } from "@ancientvoid/contracts";

export type ResolvedManifest =
  | { status: "none" }
  | { status: "ok"; manifest: WorkspaceManifest; manifestHash: string }
  | { status: "invalid"; manifestHash: string | null; reason: string };
