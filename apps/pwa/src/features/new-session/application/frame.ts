/** P112 T112.92 — injizierte Ports für new-session. */
import { useEffect, useState } from "preact/hooks";
import type { NewSessionApiPort, NewSessionDraftPort, NewSessionHubStatus, NewSessionIntakePort, NewSessionKit, NewSessionShell } from "./ports.ts";

export type NewSessionFrame = {
  api: NewSessionApiPort;
  drafts: NewSessionDraftPort;
  intake: NewSessionIntakePort;
  kit: NewSessionKit;
  shell: NewSessionShell;
};

let wired: NewSessionFrame | null = null;

export function wireNewSession(frame: NewSessionFrame): void {
  if (wired) throw new Error("new-session already wired");
  wired = frame;
}

export function resetNewSession(): void {
  wired = null;
}

export function newSessionFrame(): NewSessionFrame {
  if (!wired) throw new Error("new-session not wired");
  return wired;
}

export function useHubStatus(everyMs = 1000): NewSessionHubStatus {
  const { shell } = newSessionFrame();
  const [snapshot, setSnapshot] = useState(shell.getHubStatus);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      setSnapshot(shell.getHubStatus());
    };
    const onChange = () => {
      if (timer === null) timer = setTimeout(flush, everyMs);
    };
    const off = shell.subscribeHubStatus(onChange);
    flush();
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, [everyMs, shell]);
  return snapshot;
}
