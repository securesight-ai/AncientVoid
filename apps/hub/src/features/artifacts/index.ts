/**
 * EPIC-P106 T106.17 — Feature `artifacts` (ADR-0146): was ein Zug im Arbeitsordner erzeugt hat,
 * und was davon dauerhaft in den Anhang-Speicher gehört (ADR-0130).
 *
 * Nach außen geht die Fabrik mit den Ports des Features (Arbeitsordner-Blick = core-Modul `code`);
 * Typen für Verbraucher liegen in `application/ports.ts`, weil die Feature-Oberfläche nach D2 nur
 * `composition/` und `main.ts` importieren dürfen.
 */
import type { OrdnerDateien } from "./application/ports.ts";
import {
  collectArtifacts,
  namedPathsOfText,
  relativeHint,
  writtenPathsOfToolUse,
  type CollectArtifactsInput,
  type CollectArtifactsResult,
} from "./infrastructure/collect.ts";
import { snapshotArtifact, type SnapshotInput, type SnapshotResult } from "./infrastructure/snapshot.ts";

/** Was `artifacts` von außen braucht: den Blick in den Arbeitsordner (core: `code`). */
export interface ArtifactsPorts {
  files: OrdnerDateien;
}

/** Die API mit eingespieltem Port — dieselben Aufrufe wie früher in core, nur ohne Kernimport. */
export interface ArtifactsApi {
  collect(input: Omit<CollectArtifactsInput, "files">): Promise<CollectArtifactsResult>;
  snapshot(input: Omit<SnapshotInput, "files">): Promise<SnapshotResult>;
  /** Text-/Ereignis-Helfer, die sessions für Sammel- und Freigabetexte braucht. */
  writtenPathsOfToolUse: typeof writtenPathsOfToolUse;
  namedPathsOfText: typeof namedPathsOfText;
  relativeHint: typeof relativeHint;
}

/** Feature-Fabrik: eine Fabrik, ein Parameter (D4). */
export function createArtifactsFeature(ports: ArtifactsPorts): ArtifactsApi {
  return {
    collect: (input) => collectArtifacts({ ...input, files: ports.files }),
    snapshot: (input) => snapshotArtifact({ ...input, files: ports.files }),
    writtenPathsOfToolUse,
    namedPathsOfText,
    relativeHint,
  };
}
