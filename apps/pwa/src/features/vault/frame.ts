import type { ComponentChild } from "preact";
import type { VaultClient } from "./application/ports.ts";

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

let wired: VaultFrame | null = null;

export function wireVaultFrame(frame: VaultFrame): void {
  if (wired) throw new Error("vault frame already wired");
  wired = frame;
}

function requireFrame(): VaultFrame {
  if (!wired) throw new Error("vault frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}

export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
}

export function vaultApi(): VaultClient {
  return requireFrame().api;
}

export function vaultHashes(): VaultHashes {
  return requireFrame().hashes;
}

export function renderVaultFileViewer(props: { path: string }): ComponentChild {
  return requireFrame().renderFileViewer(props);
}

export function renderVaultKnowledge(): ComponentChild {
  return requireFrame().renderKnowledge();
}

export function vaultCopyText(text: string): Promise<boolean> {
  return requireFrame().copyText(text);
}
