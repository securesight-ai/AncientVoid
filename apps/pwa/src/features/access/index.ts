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
import { createProposalCardPort, createProposalDialog } from "./application/proposal-dialog.ts";
import { AccessProposalDialog } from "./presentation/AccessProposalDialog.tsx";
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
  AccessProposalDialog: typeof AccessProposalDialog;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: AccessFrame;
}

export function createAccessFeature(deps: AccessFeatureDeps): AccessFeature {
  const frame: AccessFrame = {
    api: deps.api,
    copy: deps.copy,
    shell: deps.shell,
    secretHold: deps.secretHold,
    proposalDialog: createProposalDialog(),
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(AccessFrameContext.Provider, { value: frame }, children) as VNode;
  return { AccessSettings, SecretHoldDialog, AccessProposalDialog, Provider, frame };
}

/** EPIC-P124 T124.5: die App verbindet damit die Karte im Chat (Feature `session`) mit dem Dialog dieses Features. */
export { createProposalCardPort };
