/**
 * P112 T112.98 — die Kits der Features, die nur die Session-Fläche zeigt (max-lines in wire-frame).
 */
import { formatBytes } from "../features/files/domain/files-model.ts";
import { FileViewer } from "../features/files/presentation/FileViewer.tsx";
import { wireGitGraphFeature } from "./wire-git-graph.ts";
import { graphFeature } from "./wire-graph.ts";
import { wireLoopsFeature } from "./wire-loops.ts";

export function wireSessionKits() {
  return { gitGraph: wireGitGraphFeature(), graph: { GraphPane: graphFeature.GraphPane }, loops: wireLoopsFeature(), files: { FileViewer, formatBytes } };
}
