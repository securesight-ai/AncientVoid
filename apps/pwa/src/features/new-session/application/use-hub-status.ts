import { useEffect, useState } from "preact/hooks";
import type { NewSessionHubStatus } from "./ports.ts";
import { useNewSessionFrame } from "./frame-context.ts";

export function useHubStatus(everyMs = 1000): NewSessionHubStatus {
  const { shell } = useNewSessionFrame();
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
