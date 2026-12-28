/** P112 T112.126 — Frame des Moduls nyx: injizierte Ports. Die Instanz entsteht in `createNyxFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { ComponentChildren } from "preact";
import type {
  NyxApprovalsUi,
  NyxClient,
  NyxDetachProps,
  NyxDisplay,
  NyxHub,
  NyxShell,
  PopoutResult,
  PopoutTarget,
} from "./ports.ts";
export type NyxFrame = {
  gallery: import("../application/ports.ts").GalleryPort;
  api: NyxClient;
  hub: NyxHub;
  shell: NyxShell;
  /** Port: Anzeigezustand — die Regel besitzt session. */
  display: NyxDisplay;
  approvalsUi: NyxApprovalsUi;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: NyxDetachProps) => ComponentChildren;
};
