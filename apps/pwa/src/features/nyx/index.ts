import type {
  NyxApprovalsUi,
  NyxClient,
  NyxDetachProps,
  NyxDisplay,
  NyxHub,
  NyxShell,
  PopoutResult,
  PopoutTarget,
} from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { NyxFrame } from "./application/frame.ts";
import { NyxFrameContext } from "./application/frame-context.ts";
import { NyxButton, NyxSprite, NyxWindow } from "./presentation/Nyx.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NyxFeatureDeps {
  gallery: import("./application/ports.ts").GalleryPort;
  api: NyxClient;
  hub: NyxHub;
  shell: NyxShell;
  /** Port: Anzeigezustand — die Regel besitzt session. */
  display: NyxDisplay;
  approvalsUi: NyxApprovalsUi;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: NyxDetachProps) => ComponentChildren;
}

export interface NyxFeature {
  NyxButton: typeof NyxButton;
  NyxWindow: typeof NyxWindow;
  NyxSprite: typeof NyxSprite;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: NyxFrame;
}

export function createNyxFeature(deps: NyxFeatureDeps): NyxFeature {
  const frame: NyxFrame = {
    gallery: deps.gallery,
    api: deps.api,
    hub: deps.hub,
    shell: deps.shell,
    display: deps.display,
    approvalsUi: deps.approvalsUi,
    openPopout: deps.openPopout,
    DetachButton: deps.DetachButton,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(NyxFrameContext.Provider, { value: frame }, children) as VNode;
  return { NyxButton, NyxWindow, NyxSprite, Provider, frame };
}
