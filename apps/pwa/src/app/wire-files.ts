/**
 * P112 T112.100 — Dateien: Fenster-Callbacks aus wire-frame, der Rest aus der Shell.
 */
import { appHttp } from "../shared/session/http.ts";
import { createFilesFeature, type FilesFeatureDeps } from "../features/files/index.ts";
import { createPollLoop } from "../features/fleet/application/poll-loop.ts";
import { codeHash } from "./route.ts";
// Ebenen, Kürzel, Projektnamen und Quellen (bestehende Baseline-Kante).
import { projectName, projectTail } from "./project-name.ts";
import { addSource } from "./sources.ts";
import { onLayerOpen } from "./layers.ts";
import { registerShortcut } from "./shortcut-registry.ts";

type ShellDeps = Pick<FilesFeatureDeps, "openContent" | "openPopout" | "canDetach" | "pointerOutside" | "getHubStatus" | "subscribeHubStatus">;

export function wireFilesFeature(shell: ShellDeps): ReturnType<typeof createFilesFeature> {
  return createFilesFeature({
    http: appHttp,
    ...shell,
    onFilesLayerOpen: (fn) => onLayerOpen("files", fn),
    onToggleShortcut: (fn) => registerShortcut("files.toggle", fn),
    createPollLoop,
    projectName,
    projectTail,
    addCodeSource: (sessionId, ref) => {
      addSource(sessionId, { id: ref.id, kind: "code", label: ref.label, excerpt: ref.excerpt, hash: codeHash(sessionId, ref.path, ref.line) });
    },
  });
}
