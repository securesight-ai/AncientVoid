/**
 * P112 T112.98 — die Kits der Features, die nur die Session-Fläche zeigt, und ihre Ablage/HTTP-Seite (max-lines in wire-frame).
 */
import { formatBytes } from "../features/files/domain/files-model.ts";
import { sessionDeviceStore } from "../features/session/infrastructure/device-store.ts";
import { sessionAwareApi } from "../features/session/infrastructure/session-api.ts";
import { FileViewer } from "../features/files/presentation/FileViewer.tsx";
import { wireGitGraphFeature } from "./wire-git-graph.ts";
import { h } from "preact";
import { SpeakButton } from "../features/approvals/presentation/SpeakButton.tsx";
import { pageHash } from "./route.ts";
import { countStep, motionAllowed } from "./motion.ts";
import { graphFeature } from "./wire-graph.ts";
import { wireLoopsFeature } from "./wire-loops.ts";

export function wireSessionKits() {
  const speak = (props: { text: string }) => h(SpeakButton, props);
  const openNewSession = () => {
    location.hash = pageHash("new");
  };
  return { SpeakButton: speak, openNewSession, motion: { allowed: motionAllowed, step: countStep }, device: sessionDeviceStore, sessionApiFor: sessionAwareApi, gitGraph: wireGitGraphFeature(), graph: { GraphPane: graphFeature.GraphPane }, loops: wireLoopsFeature(), files: { FileViewer, formatBytes } };
}
