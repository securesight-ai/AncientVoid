/**
 * EPIC-P106 T106.17 — Composition-Bindung für `artifacts` (ADR-0146): der Arbeitsordner-Blick
 * zeigt auf das core-Modul `code`. `@ancientvoid/core` steht hier und nur hier, solange code dort
 * liegt (Muster `composition/commands.ts`).
 */
import { fileMeta, mimeOf, resolveFile } from "@ancientvoid/core";
import { createArtifactsFeature, type ArtifactsApi } from "../features/artifacts/index.ts";
import type { CollectArtifactsInput } from "../features/artifacts/infrastructure/collect.ts";
import type { SnapshotInput } from "../features/artifacts/infrastructure/snapshot.ts";

/** Aliasse der Text-/Pfad-Helfer, die sessions und die eingefrorenen Tests aus `@ancientvoid/core` zogen. */
export { namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../features/artifacts/infrastructure/collect.ts";

/** Composition Root: bindet die Ports des Features an `code`. */
export function wireArtifacts(): ArtifactsApi {
  return createArtifactsFeature({ files: { resolveFile, fileMeta, mimeOf } });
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
