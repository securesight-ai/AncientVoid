/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für vault. */
export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";

export type VaultFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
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
