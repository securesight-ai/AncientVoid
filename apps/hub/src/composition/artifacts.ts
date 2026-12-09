/**
 * EPIC-P106 T106.17 / T106.57 — Composition-Bindung für `artifacts` (ADR-0146): der
 * Arbeitsordner-Blick kommt aus der Hub-Fläche `code`; die Composition reicht ihn durch
 * den schmalen Hafen des Features, das Artefakt-Feature selbst importiert keine Fläche.
 */
import { codeSurface } from "./code.ts";
import { createArtifactsFeature, type ArtifactsApi } from "../features/artifacts/index.ts";
import type { CollectArtifactsInput } from "../features/artifacts/infrastructure/collect.ts";
import type { SnapshotInput } from "../features/artifacts/infrastructure/snapshot.ts";

/** Aliasse der Text-/Pfad-Helfer, die sessions und die eingefrorenen Tests aus `@ancientvoid/core` zogen. */
export { namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../features/artifacts/infrastructure/collect.ts";

/** Composition Root: bindet die Ports des Features an `code`. */
export function wireArtifacts(): ArtifactsApi {
  return createArtifactsFeature({ files: { resolveFile: codeSurface.resolveFile, fileMeta: codeSurface.fileMeta, mimeOf: codeSurface.mimeOf } });
}

const artifacts = wireArtifacts();

/**
 * Aliasse **nur** für die eingefrorenen Tests, die `collectArtifacts`/`snapshotArtifact` bisher aus
 * `@ancientvoid/core` zogen (Muster `listVcsSurfaces` aus #824). Produktivcode nutzt die Fabrik.
 */
export function collectArtifacts(input: Omit<CollectArtifactsInput, "files">) {
  return artifacts.collect(input);
}

export function snapshotArtifact(input: Omit<SnapshotInput, "files">) {
  return artifacts.snapshot(input);
}
