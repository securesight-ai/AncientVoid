import { useEffect, useState } from "preact/hooks";
import type { ChatHarnessInfo, ChatHarnessPort } from "./ports.ts";

/**
 * Adapterwissen für die Chat-Fläche — aus dem Application-Layer, damit die Präsentation
 * keinen Hub-Zugang selbst anfasst.
 */
export function useChatHarness(
  adapterId: string | null,
  harness: ChatHarnessPort,
): ChatHarnessInfo | null {
  const [info, setInfo] = useState<ChatHarnessInfo | null>(null);
  useEffect(() => {
    if (adapterId === null) {
      setInfo(null);
      return;
    }
    let live = true;
    setInfo(null);
    void harness.info(adapterId).then((next) => {
      if (live) setInfo(next);
    });
    return () => { live = false; };
  }, [adapterId, harness]);
  return info;
}
