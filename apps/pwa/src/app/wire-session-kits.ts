/**
 * P112 T112.98 — die Kits der Features, die nur die Session-Fläche zeigt, und ihre Ablage/HTTP-Seite (max-lines in wire-frame).
 */
import { appHttp } from "../shared/session/http.ts";
import { formatBytes } from "../features/files/domain/files-model.ts";
import { sessionDeviceStore } from "../features/session/infrastructure/device-store.ts";
import { createSessionAwareApi } from "../features/session/infrastructure/session-api.ts";
import { FileViewer } from "../features/files/presentation/FileViewer.tsx";
import type { FrameUse } from "./frame-providers.ts";
import { wireGitGraphFeature } from "./wire-git-graph.ts";
import { h } from "preact";
import { SpeakButton } from "../features/approvals/presentation/SpeakButton.tsx";
import { pageHash } from "./route.ts";
import { copyIntoShelf } from "./clipboard-copy.ts";
import { field, getHere, registerField, setHere, touchField, type FieldId } from "./command-context.ts";
import { openLayer } from "./layers.ts";
import { registerShortcut } from "./shortcut-registry.ts";
import { addSource, consumeSources, sourcesBlock, sourcesOf, subscribeSourceJump } from "./sources.ts";
import { countStep, motionAllowed } from "./motion.ts";
import { graphFeature } from "./wire-graph.ts";
import { wireLoopsFeature } from "./wire-loops.ts";

export function wireSessionKits(use: FrameUse) {
  const speak = (props: { text: string }) => h(SpeakButton, props);
  const openNewSession = () => {
    location.hash = pageHash("new");
  };
  const shell = {
    addSource,
    sourcesOf,
    sourcesBlock,
    consumeSources,
    subscribeSourceJump,
    getHere,
    setHere,
    registerField,
    setField: (id: FieldId, text: string) => field(id)?.set(text),
    touchField,
    registerShortcut,
    openLayer,
    copyIntoShelf,
  };
  return { shell, SpeakButton: speak, openNewSession, motion: { allowed: motionAllowed, step: countStep }, device: sessionDeviceStore, sessionApiFor: createSessionAwareApi(appHttp), tailToken: appHttp.token, gitGraph: wireGitGraphFeature(use), graph: { GraphPane: graphFeature.GraphPane }, loops: wireLoopsFeature(), files: { FileViewer, formatBytes } };
}
