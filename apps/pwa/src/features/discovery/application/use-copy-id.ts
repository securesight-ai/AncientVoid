import { useEffect, useRef, useState } from "preact/hooks";
import { useDiscoveryFrame } from "./frame-context.ts";

const FEEDBACK_MS = 1500;

/** Session-Id in die Zwischenablage; `copied` zeigt 1,5 s lang, dass es geklappt hat. Der Timer endet mit der Karte. */
export function useCopyId(id: string) {
  const { copy } = useDiscoveryFrame();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copyId = async () => {
    if (!(await copy.copyId(id))) return;
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), FEEDBACK_MS);
  };
  return { copied, copyId: () => void copyId() };
}
