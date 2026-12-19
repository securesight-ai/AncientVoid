import type { ComponentChild } from "preact";
import type { VaultClient } from "./ports.ts";

/** P101 T101.11/T101.15 — injizierte Fenster-/Shell-/Port-Callbacks für vault. */
export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";

export type VaultHashes = {
  pageVault: () => string;
  vaultFile: (path: string) => string;
  vaultKnowledge: () => string;
};

export type VaultFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  api: VaultClient;
  hashes: VaultHashes;
  renderFileViewer: (props: { path: string }) => ComponentChild;
  renderKnowledge: () => ComponentChild;
  copyText: (text: string) => Promise<boolean>;
};
