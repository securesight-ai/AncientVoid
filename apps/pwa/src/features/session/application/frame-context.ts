import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { HubStatus, SessionFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSessionFeature` liefert. */
export const SessionFrameContext = createContext<SessionFrame | null>(null);

export function useSessionFrame(): SessionFrame {
  const frame = useContext(SessionFrameContext);
  if (!frame) throw new Error("session frame not wired");
  return frame;
}

export function useHubStatus(everyMs = 1000): HubStatus {
  const frame = useSessionFrame();
  const [snapshot, setSnapshot] = useState(frame.getHubStatus);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      setSnapshot(frame.getHubStatus());
    };
    const onChange = () => {
      if (timer === null) timer = setTimeout(flush, everyMs);
    };
    const off = frame.subscribeHubStatus(onChange);
    flush();
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, [everyMs, frame]);
  return snapshot;
}
