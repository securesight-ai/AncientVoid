import { useState } from "preact/hooks";
import { useAccessFrame } from "./frame-context.ts";

/** Pfad in die Zwischenablage legen; `copied` zeigt, ob es geklappt hat, `reset` nimmt die Anzeige zurück. */
export function useCopyPath() {
  const accessFrame = useAccessFrame();
  const [result, setResult] = useState<boolean | null>(null);
  return {
    copied: result === true,
    failed: result === false,
    copy: (path: string) => void accessFrame.copy.copyPath(path).then(setResult, () => setResult(false)),
    reset: () => setResult(null),
  };
}
