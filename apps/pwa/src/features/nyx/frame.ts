/** P101 T101.11 — injizierte Fenster-/Shell-Callbacks für nyx. */
import type { ComponentChildren } from "preact";

export type PopoutTarget = Record<string, unknown> & { kind: string };
export type PopoutResult = "opened" | "focused" | "blocked";

export type NyxFrame = {
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: {
    target: PopoutTarget;
    label: string;
    onDetached?: () => void;
    class?: string;
  }) => ComponentChildren;
};

let wired: NyxFrame | null = null;

export function wireNyxFrame(frame: NyxFrame): void {
  if (wired) throw new Error("nyx frame already wired");
  wired = frame;
}

function requireFrame(): NyxFrame {
  if (!wired) throw new Error("nyx frame not wired");
  return wired;
}

export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
}

export function DetachButton(props: {
  target: PopoutTarget;
  label: string;
  onDetached?: () => void;
  class?: string;
}): ComponentChildren {
  return requireFrame().DetachButton(props);
}
