import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { Http } from "../../shared/session/http.ts";
import type { FilesFrame, FilesShell } from "./application/frame.ts";
import { FilesFrameContext } from "./application/frame-context.ts";
import { createBasket } from "./application/basket.ts";
import { createOpenRequests, type FilesOpenPath, type FilesOpenRoot } from "./application/open-requests.ts";
import { formatBytes } from "./domain/files-model.ts";
import { createFilesApiFor } from "./infrastructure/api.ts";
import { fileDraftStore } from "./infrastructure/draft-store.ts";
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
  createPollLoop: FilesShell["createPollLoop"];
  projectName: FilesShell["projectName"];
  projectTail: FilesShell["projectTail"];
  addCodeSource: FilesShell["addCodeSource"];
}

export interface FilesFeature {
  FileViewer: typeof FileViewer;
  formatBytes: (n: number) => string;
  /** Dateibaum auf einem Projektordner öffnen (z. B. aus der Projekt-Ansicht). */
  requestOpenRoot: (detail: FilesOpenRoot) => void;
  /** Datei einer Session öffnen (z. B. aus dem Git-Graph). */
  requestOpenPath: (detail: FilesOpenPath) => void;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: FilesFrame;
}

export function createFilesFeature(deps: FilesFeatureDeps): FilesFeature {
  const openRequests = createOpenRequests();
  const frame: FilesFrame = {
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    canDetach: deps.canDetach,
    pointerOutside: deps.pointerOutside,
    getHubStatus: deps.getHubStatus,
    subscribeHubStatus: deps.subscribeHubStatus,
    onFilesLayerOpen: deps.onFilesLayerOpen,
    onToggleShortcut: deps.onToggleShortcut,
    createPollLoop: deps.createPollLoop,
    projectName: deps.projectName,
    projectTail: deps.projectTail,
    addCodeSource: deps.addCodeSource,
    apiFor: createFilesApiFor(deps.http),
    state: { load: loadFilesState, save: saveFilesState },
    drafts: fileDraftStore,
    basket: createBasket(),
    openRequests,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(FilesFrameContext.Provider, { value: frame }, children) as VNode;
  return { FileViewer, formatBytes, requestOpenRoot: openRequests.requestOpenRoot, requestOpenPath: openRequests.requestOpenPath, Provider, frame };
}
