/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für commands. */
export type OpenContentRef = {
  sessionId: string;
  hostId?: string;
  content?: Record<string, unknown> & { kind: string };
};

export type CommandsFrame = {
  openContent: (ref: OpenContentRef) => boolean;
  /** P101 T101.12: Cross-Feature ohne CustomEvent / Feature-Import. */
  setOverviewFilter: (filter: string) => void;
  requestCodeSearch: () => void;
};

let wired: CommandsFrame | null = null;

export function wireCommandsFrame(frame: CommandsFrame): void {
  if (wired) throw new Error("commands frame already wired");
  wired = frame;
}

function requireFrame(): CommandsFrame {
  if (!wired) throw new Error("commands frame not wired");
  return wired;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}

export function setOverviewFilter(filter: string): void {
  requireFrame().setOverviewFilter(filter);
}

export function requestCodeSearch(): void {
  requireFrame().requestCodeSearch();
}
