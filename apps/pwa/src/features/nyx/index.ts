import type { ComponentChildren } from "preact";
import type {
  NyxApprovalsUi,
  NyxClient,
  NyxDetachProps,
  NyxShell,
  PopoutResult,
  PopoutTarget,
} from "./application/ports.ts";
import { resetNyx, wireNyx } from "./application/frame.ts";
import { NyxButton, NyxSprite, NyxWindow } from "./presentation/Nyx.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NyxFeatureDeps {
  api: NyxClient;
  shell: NyxShell;
  approvalsUi: NyxApprovalsUi;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: NyxDetachProps) => ComponentChildren;
}

export interface NyxFeature {
  NyxButton: typeof NyxButton;
  NyxWindow: typeof NyxWindow;
  NyxSprite: typeof NyxSprite;
}

export function createNyxFeature(deps: NyxFeatureDeps): NyxFeature {
  resetNyx();
  wireNyx({
    api: deps.api,
    shell: deps.shell,
    approvalsUi: deps.approvalsUi,
    openPopout: deps.openPopout,
    DetachButton: deps.DetachButton,
  });
  return { NyxButton, NyxWindow, NyxSprite };
}
