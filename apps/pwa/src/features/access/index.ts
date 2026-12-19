import type {
  AccessClient,
  AccessCopyPort,
  AccessSecretHoldPort,
  AccessShell,
} from "./application/ports.ts";
import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { AccessFrame } from "./application/frame.ts";
import { AccessFrameContext } from "./application/frame-context.ts";
import { AccessSettings } from "./presentation/AccessSettings.tsx";
import { SecretHoldDialog } from "./presentation/SecretHoldDialog.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface AccessFeatureDeps {
  api: AccessClient;
  copy: AccessCopyPort;
  shell: AccessShell;
  secretHold: AccessSecretHoldPort;
}

export interface AccessFeature {
  AccessSettings: typeof AccessSettings;
  SecretHoldDialog: typeof SecretHoldDialog;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: AccessFrame;
}

export function createAccessFeature(deps: AccessFeatureDeps): AccessFeature {
  const frame: AccessFrame = { api: deps.api, copy: deps.copy, shell: deps.shell, secretHold: deps.secretHold };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(AccessFrameContext.Provider, { value: frame }, children) as VNode;
  return { AccessSettings, SecretHoldDialog, Provider, frame };
}
