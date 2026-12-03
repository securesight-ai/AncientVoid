/** P101 T101.11 — injizierte Fenster-Callbacks für overview. */
export type PopoutTarget = Record<string, unknown> & { kind: string };

export type OverviewFrame = {
  useOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  targetKey: (target: PopoutTarget) => string;
};

let wired: OverviewFrame | null = null;

export function wireOverviewFrame(frame: OverviewFrame): void {
  if (wired) throw new Error("overview frame already wired");
  wired = frame;
}

function requireFrame(): OverviewFrame {
  if (!wired) throw new Error("overview frame not wired");
  return wired;
}

export function useOpenWindows(): Record<string, { id: string; target: PopoutTarget; lastSeen: number }> {
  return requireFrame().useOpenWindows();
}

export function targetKey(target: PopoutTarget): string {
  return requireFrame().targetKey(target);
}
