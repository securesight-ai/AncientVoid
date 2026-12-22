import { useMemo } from "preact/hooks";
import { useSearchFrame } from "./frame-context.ts";
import type { SearchClient } from "./ports.ts";

/** Der Such-Client für den Host der Session; ändert sich nur mit dem Host. */
export function useSearchClient(hostId: string | null): SearchClient {
  const searchFrame = useSearchFrame();
  return useMemo(() => searchFrame.api.forHost(hostId), [hostId]);
}
