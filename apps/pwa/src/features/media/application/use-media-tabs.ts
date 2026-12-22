import { useEffect, useState } from "preact/hooks";
import type { MediaTab } from "@ancientvoid/contracts";
import { useMediaFrame } from "./frame-context.ts";

/** Die Reiter des Medien-Hubs aus der Registry des Hubs; leer, solange sie lädt oder nicht antwortet. */
export function useMediaTabs(): MediaTab[] {
  const { player } = useMediaFrame();
  const [tabs, setTabs] = useState<MediaTab[]>([]);
  useEffect(() => {
    void player
      .tabs()
      .then((x) => setTabs(Array.isArray(x) ? x : []))
      .catch(() => setTabs([]));
  }, []);
  return tabs;
}
