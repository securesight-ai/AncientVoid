/** P112 T112.79 — injizierte API-/Shell-/Fenster-Callbacks für code. */
import type { CodeApiPort, CodeShell, OpenContentRef } from "./ports.ts";

export type CodeFrame = {
  api: CodeApiPort;
  shell: CodeShell;
  openContent: (ref: OpenContentRef) => boolean;
};

let wired: CodeFrame | null = null;

export function wireCode(frame: CodeFrame): void {
  if (wired) throw new Error("code already wired");
  wired = frame;
}

export function resetCode(): void {
  wired = null;
}

function requireFrame(): CodeFrame {
  if (!wired) throw new Error("code not wired");
  return wired;
}

export function codeApi(): CodeApiPort {
  return requireFrame().api;
}

export function codeShell(): CodeShell {
  return requireFrame().shell;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}
