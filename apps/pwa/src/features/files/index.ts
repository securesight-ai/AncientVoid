import type { Http } from "../../shared/session/http.ts";
import { resetFilesFrame, wireFilesFrame, type FilesShell } from "./application/frame.ts";
import { formatBytes } from "./domain/files-model.ts";
import { createFilesApiFor } from "./infrastructure/api.ts";
import { loadFilesState, saveFilesState } from "./infrastructure/state-store.ts";
import { FileViewer } from "./presentation/FileViewer.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface FilesFeatureDeps {
  http: Http;
  openContent: FilesShell["openContent"];
  openPopout: FilesShell["openPopout"];
  canDetach: FilesShell["canDetach"];
  pointerOutside: FilesShell["pointerOutside"];
  getHubStatus: FilesShell["getHubStatus"];
  subscribeHubStatus: FilesShell["subscribeHubStatus"];
  onFilesLayerOpen: FilesShell["onFilesLayerOpen"];
  onToggleShortcut: FilesShell["onToggleShortcut"];
  projectName: FilesShell["projectName"];
  projectTail: FilesShell["projectTail"];
  addCodeSource: FilesShell["addCodeSource"];
}

export interface FilesFeature {
  FileViewer: typeof FileViewer;
  formatBytes: (n: number) => string;
}

export function createFilesFeature(deps: FilesFeatureDeps): FilesFeature {
  resetFilesFrame();
  wireFilesFrame({
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    canDetach: deps.canDetach,
    pointerOutside: deps.pointerOutside,
    getHubStatus: deps.getHubStatus,
    subscribeHubStatus: deps.subscribeHubStatus,
    onFilesLayerOpen: deps.onFilesLayerOpen,
    onToggleShortcut: deps.onToggleShortcut,
    projectName: deps.projectName,
    projectTail: deps.projectTail,
    addCodeSource: deps.addCodeSource,
    apiFor: createFilesApiFor(deps.http),
    state: { load: loadFilesState, save: saveFilesState },
  });
  return { FileViewer, formatBytes };
}
