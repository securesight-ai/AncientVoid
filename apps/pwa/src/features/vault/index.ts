import type { ComponentChild, ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { VaultClient, VaultDeviceStore } from "./application/ports.ts";
import type { ObsidianLink, OpenContentRef, PopoutResult, PopoutTarget, VaultFrame, VaultHashes } from "./application/frame.ts";
import { VaultFrameContext } from "./application/frame-context.ts";
import { VaultPane } from "./presentation/VaultPane.tsx";
import { VaultTabs } from "./presentation/VaultTabs.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface VaultFeatureDeps {
  api: VaultClient;
  device: VaultDeviceStore;
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  hashes: VaultHashes;
  renderFileViewer: (props: { path: string }) => ComponentChild;
  renderKnowledge: () => ComponentChild;
  copyText: (text: string) => Promise<boolean>;
  useObsidianLink: (vaultRoot: string | null, path?: string) => ObsidianLink | null;
}

export interface VaultFeature {
  VaultPane: typeof VaultPane;
  VaultTabs: typeof VaultTabs;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: VaultFrame;
}

export function createVaultFeature(deps: VaultFeatureDeps): VaultFeature {
  const frame: VaultFrame = {
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    api: deps.api,
    device: deps.device,
    hashes: deps.hashes,
    renderFileViewer: deps.renderFileViewer,
    renderKnowledge: deps.renderKnowledge,
    copyText: deps.copyText,
    useObsidianLink: deps.useObsidianLink,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(VaultFrameContext.Provider, { value: frame }, children) as VNode;
  return { VaultPane, VaultTabs, Provider, frame };
}
