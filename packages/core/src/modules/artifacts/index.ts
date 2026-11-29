/** Public API of this module (ADR-0020). Other modules import only from here. */
export { collectArtifacts, writtenPathsOfToolUse, namedPathsOfText, relativeHint, type ArtifactCollector } from "./collect.ts";
export { snapshotArtifact, isSecretPath, type SnapshotError, type SnapshotInput, type SnapshotResult } from "./snapshot.ts";
