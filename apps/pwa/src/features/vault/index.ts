import type { ComponentChild } from "preact";
import type { VaultClient } from "./application/ports.ts";
import {
  wireVaultFrame,
  type OpenContentRef,
  type PopoutResult,
  type PopoutTarget,
  type VaultHashes,
} from "./frame.ts";
import { VaultPane } from "./presentation/VaultPane.tsx";
import { VaultTabs } from "./presentation/VaultTabs.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface VaultFeatureDeps {
  api: VaultClient;
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  hashes: VaultHashes;
  renderFileViewer: (props: { path: string }) => ComponentChild;
  renderKnowledge: () => ComponentChild;
  copyText: (text: string) => Promise<boolean>;
}

export interface VaultFeature {
  VaultPane: typeof VaultPane;
  VaultTabs: typeof VaultTabs;
}

export function createVaultFeature(deps: VaultFeatureDeps): VaultFeature {
  wireVaultFrame({
    openContent: deps.openContent,
    openPopout: deps.openPopout,
    api: deps.api,
    hashes: deps.hashes,
    renderFileViewer: deps.renderFileViewer,
    renderKnowledge: deps.renderKnowledge,
    copyText: deps.copyText,
  });
  return { VaultPane, VaultTabs };
}

export type { VaultClient } from "./application/ports.ts";
export { createVaultHttpClient } from "./infrastructure/api.ts";
export { VaultPane } from "./presentation/VaultPane.tsx";
export { VaultTabs } from "./presentation/VaultTabs.tsx";
