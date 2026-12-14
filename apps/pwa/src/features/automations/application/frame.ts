/** P112 T112.90 — injizierte Ports für automations. */
import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { AutomationCachePort, AutomationsApiPort, AutomationsClient, AutomationsShell } from "./ports.ts";

export type AutomationsFrame = { api: AutomationsApiPort; cache: AutomationCachePort; shell: AutomationsShell };

let wired: AutomationsFrame | null = null;

export function wireAutomations(frame: AutomationsFrame): void {
  if (wired) throw new Error("automations already wired");
  wired = frame;
}

export function resetAutomations(): void {
  wired = null;
}

export function automationsFrame(): AutomationsFrame {
  if (!wired) throw new Error("automations not wired");
  return wired;
}

/** Client des gewählten Ausführungsrechners. */
export const ClientContext = createContext<AutomationsClient | null>(null);

export function useClient(): AutomationsClient {
  const client = useContext(ClientContext);
  if (!client) throw new Error("automations client fehlt");
  return client;
}

export function useHubStatus(everyMs = 1000): ReturnType<AutomationsShell["getHubStatus"]> {
  const { shell } = automationsFrame();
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
