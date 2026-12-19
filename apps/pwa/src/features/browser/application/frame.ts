/** P112 T112.126 — Der Frame des Browser-Moduls: injizierte API-/Shell-/Fenster-Callbacks. Die Instanz
 * entsteht in `createBrowserFeature` und erreicht die Komponenten über den Context der Präsentation. */
import type {
  BrowserClient,
  BrowserHubStatus,
  BrowserShell,
  OpenContentRef,
  PopoutResult,
  PopoutTarget,
} from "./ports.ts";

export type BrowserFrame = {
  api: BrowserClient;
  shell: BrowserShell;
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  getHubStatus: () => BrowserHubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
};
