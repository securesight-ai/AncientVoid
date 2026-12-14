/** P101 T101.11 / T112.77 — injizierte Fenster-/Shell-/API-Callbacks für nyx. */
import type { ComponentChildren } from "preact";
import type {
  NyxApprovalsUi,
  NyxClient,
  NyxDetachProps,
  NyxShell,
  PopoutResult,
  PopoutTarget,
} from "./ports.ts";

export type { PopoutResult, PopoutTarget } from "./ports.ts";

export type NyxFrame = {
  api: NyxClient;
  shell: NyxShell;
  approvalsUi: NyxApprovalsUi;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: NyxDetachProps) => ComponentChildren;
};

let wired: NyxFrame | null = null;

export function wireNyx(frame: NyxFrame): void {
  if (wired) throw new Error("nyx already wired");
  wired = frame;
}

export function resetNyx(): void {
  wired = null;
}

function requireFrame(): NyxFrame {
  if (!wired) throw new Error("nyx not wired");
  return wired;
}

export function nyxApi(): NyxClient {
  return requireFrame().api;
}

export function nyxShell(): NyxShell {
  return requireFrame().shell;
}

export function nyxApprovalsUi(): NyxApprovalsUi {
  return requireFrame().approvalsUi;
}

export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
}

export function DetachButton(props: NyxDetachProps): ComponentChildren {
  return requireFrame().DetachButton(props);
}
