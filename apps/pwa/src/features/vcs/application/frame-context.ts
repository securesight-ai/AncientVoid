import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { VcsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createVcsFeature` liefert. */
export const VcsFrameContext = createContext<VcsFrame | null>(null);

export function useVcsFrame(): VcsFrame {
  const frame = useContext(VcsFrameContext);
  if (!frame) throw new Error("vcs not wired");
  return frame;
}
