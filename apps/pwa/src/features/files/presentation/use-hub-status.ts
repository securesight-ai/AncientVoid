import { useEffect, useState } from "preact/hooks";
import type { HubStatus } from "../application/frame.ts";
import { useFilesFrame } from "../application/frame-context.ts";

export function useHubStatus(everyMs = 1000): HubStatus {
  const frame = useFilesFrame();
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
