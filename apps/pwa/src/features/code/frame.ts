/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für code. */
export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};

export type CodeFrame = {
  openContent: (ref: OpenContentRef) => boolean;
};

let wired: CodeFrame | null = null;

export function wireCodeFrame(frame: CodeFrame): void {
  if (wired) throw new Error("code frame already wired");
  wired = frame;
}

function requireFrame(): CodeFrame {
  if (!wired) throw new Error("code frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}
