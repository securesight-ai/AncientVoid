import { useState } from "preact/hooks";
import { useAccessFrame } from "./frame-context.ts";

/** Pfad in die Zwischenablage legen; `copied` zeigt, ob es geklappt hat, `reset` nimmt die Anzeige zurück. */
export function useCopyPath() {
  const accessFrame = useAccessFrame();
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: (path: string) => void accessFrame.copy.copyPath(path).then(setCopied),
    reset: () => setCopied(false),
  };
}
