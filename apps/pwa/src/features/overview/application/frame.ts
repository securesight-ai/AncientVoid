import type { ComponentChildren } from "preact";
import { remoteHost } from "../../../shared/session/host.ts";
import type {
  OverviewApproval,
  OverviewClient,
  OverviewFirstRun,
  OverviewHashes,
  OverviewPrefs,
  OverviewSession,
  OverviewShell,
} from "./ports.ts";

/** P101 T101.11 — injizierte Fenster-Callbacks für overview. */
export type PopoutTarget = Record<string, unknown> & { kind: string };
export type FilesOpenRoot = { kind: "project"; path: string; label: string };

export type OverviewVcsRailProps = {
  session: { id: string; hostId?: string | null; project?: string };
  name: string;
};

export type OverviewFrame = {
  useOpenWindows: () => Record<string, { id: string; target: PopoutTarget; lastSeen: number }>;
  targetKey: (target: PopoutTarget) => string;
  openFilesRoot: (detail: FilesOpenRoot) => void;
  renderVcsRail: (props: OverviewVcsRailProps) => ComponentChildren;
  api: OverviewClient;
  hashes: OverviewHashes;
  firstRun: OverviewFirstRun;
  shell: OverviewShell;
  prefs: OverviewPrefs;
};

let wired: OverviewFrame | null = null;

/** Spätbindung aus App (command-context schon dort verdrahtet — keine neue shared-Kante in wire-frame/main). */
let fieldRegistrar: OverviewShell["registerField"] | null = null;

export function bindOverviewRegisterField(fn: OverviewShell["registerField"]): void {
  fieldRegistrar = fn;
  if (wired) {
    wired = { ...wired, shell: { ...wired.shell, registerField: fn } };
  }
}

export function wireOverviewFrame(frame: OverviewFrame): void {
  if (wired) throw new Error("overview frame already wired");
  const registerField: OverviewShell["registerField"] = (id, field) => {
    const fn = fieldRegistrar ?? frame.shell.registerField;
    return fn(id, field);
  };
  wired = { ...frame, shell: { ...frame.shell, registerField } };
}

/** Tests / createOverviewFeature: Frame zurücksetzen oder ersetzen. */
export function resetOverviewFrame(): void {
  wired = null;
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

export function openFilesRoot(detail: FilesOpenRoot): void {
  requireFrame().openFilesRoot(detail);
}

export function renderVcsRail(props: OverviewVcsRailProps): ComponentChildren {
  return requireFrame().renderVcsRail(props);
}

export function overviewApi(): OverviewClient {
  return requireFrame().api;
}

export function overviewHashes(): OverviewHashes {
  return requireFrame().hashes;
}

export function overviewFirstRun(): OverviewFirstRun {
  return requireFrame().firstRun;
}

export function overviewShell(): OverviewShell {
  return requireFrame().shell;
}

export function overviewPrefs(): OverviewPrefs {
  return requireFrame().prefs;
}

export function overviewSeen() {
  return requireFrame().shell.seen;
}

export function overviewRemoteHost(hostId: string | null | undefined): string | null {
  return remoteHost(hostId);
}

export function renderDiscovery(props: { onOpen: (session: OverviewSession) => void }): ComponentChildren {
  return requireFrame().shell.renderDiscovery(props);
}

export function renderHandover(props: {
  session: OverviewSession;
  onClose: () => void;
  onHandedOver: (created: OverviewSession) => void;
}): ComponentChildren {
  return requireFrame().shell.renderHandover(props);
}

export function renderLeadHandover(props: { session: OverviewSession; onClose: () => void; onMoved: (targetId: string) => void }): ComponentChildren {
  return requireFrame().shell.renderLeadHandover(props);
}

export function renderCardDecision(props: { req: OverviewApproval; onDecided: () => void }): ComponentChildren {
  return requireFrame().shell.renderCardDecision(props);
}
