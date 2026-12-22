import { useState } from "preact/hooks";
import type { DropPoint } from "./frame.ts";
import { useFilesFrame } from "./frame-context.ts";

/** Dateibaum in ein eigenes Fenster herauslösen; blockiert der Browser das Fenster, bleibt die Leiste und `popoutBlocked` ist an. */
export function useDetachTree(onDetached: () => void) {
  const filesFrame = useFilesFrame();
  const [popoutBlocked, setPopoutBlocked] = useState(false);
  const detachTree = async (drop?: DropPoint) => {
    const result = await filesFrame.openPopout({ kind: "filetree" }, drop);
    if (result === "blocked") setPopoutBlocked(true);
    else {
      setPopoutBlocked(false);
      onDetached(); // verschoben: die Seitenleiste lebt jetzt im Fenster
    }
  };
  return { popoutBlocked, detachTree };
}
