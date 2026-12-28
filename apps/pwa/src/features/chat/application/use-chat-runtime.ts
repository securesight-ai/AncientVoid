import { useEffect, useState } from "preact/hooks";
import { runtimeDisplay, type ChatRuntimeDisplay } from "../domain/runtime.ts";
import type { ChatHarnessInfo, ChatHarnessPort, ChatRuntimePort, ChatRuntimeSnapshot } from "./ports.ts";

const REFRESH_MS = 5000;

/**
 * Live-Betriebszustand für die Chat-Fläche. Die Zugriffe liegen im Application-Layer;
 * die Präsentation zeigt nur an, was Hub, Modellkatalog und frühere Züge belegen.
 */
export function useChatRuntime(
  harness: ChatHarnessPort,
  runtime: ChatRuntimePort,
  adapterId: string | null,
  currentModel: string | null,
): {
  display: ChatRuntimeDisplay;
  infos: ChatHarnessInfo[];
  snapshot: ChatRuntimeSnapshot | null;
  loading: boolean;
} {
  const [infos, setInfos] = useState<ChatHarnessInfo[]>([]);
  const [snapshot, setSnapshot] = useState<ChatRuntimeSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    const load = async (): Promise<void> => {
      const [nextInfos, nextSnapshot] = await Promise.all([harness.list(), runtime.load()]);
      if (!live) return;
      setInfos(nextInfos);
      setSnapshot(nextSnapshot);
      setLoading(false);
    };
    void load();
    const timer = setInterval(() => { void load(); }, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [harness, runtime]);

  return {
    display: runtimeDisplay(infos, snapshot, adapterId, currentModel),
    infos,
    snapshot,
    loading,
  };
}
