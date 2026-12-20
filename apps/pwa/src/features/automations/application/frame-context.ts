import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { AutomationsFrame } from "./frame.ts";
import type { AutomationsClient, AutomationsShell } from "./ports.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createAutomationsFeature` liefert. */
export const AutomationsFrameContext = createContext<AutomationsFrame | null>(null);

export function useAutomationsFrame(): AutomationsFrame {
  const frame = useContext(AutomationsFrameContext);
  if (!frame) throw new Error("automations not wired");
  return frame;
}

/** Client des gewählten Ausführungsrechners. */
export const ClientContext = createContext<AutomationsClient | null>(null);

export function useClient(): AutomationsClient {
  const client = useContext(ClientContext);
  if (!client) throw new Error("automations client fehlt");
  return client;
}

export function useHubStatus(everyMs = 1000): ReturnType<AutomationsShell["getHubStatus"]> {
  const { shell } = useAutomationsFrame();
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
