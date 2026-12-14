/** P112 T112.81 — injizierte API-/Shell-/Fenster-Callbacks für browser. */
import type {
  BrowserClient,
  BrowserHubStatus,
  BrowserShell,
  OpenContentRef,
  PopoutResult,
  PopoutTarget,
} from "./ports.ts";

export type BrowserFrame = {
  api: BrowserClient;
  shell: BrowserShell;
  openContent: (ref: OpenContentRef) => boolean;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  getHubStatus: () => BrowserHubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
};

const EMPTY: BrowserHubStatus = { sessions: [] };

let wired: BrowserFrame | null = null;

export function wireBrowser(frame: BrowserFrame): void {
  if (wired) throw new Error("browser already wired");
  wired = frame;
}

export function resetBrowser(): void {
  wired = null;
}

function requireFrame(): BrowserFrame {
  if (!wired) throw new Error("browser not wired");
  return wired;
}

export function browserApi(): BrowserClient {
  return requireFrame().api;
}

export function browserShell(): BrowserShell {
  return requireFrame().shell;
}

export function openWorkspaceContent(ref: OpenContentRef): boolean {
  return requireFrame().openContent(ref);
}

export function openPopout(target: PopoutTarget): Promise<PopoutResult> {
  return requireFrame().openPopout(target);
}

export function getHubStatus(): BrowserHubStatus {
  return wired?.getHubStatus() ?? EMPTY;
}
