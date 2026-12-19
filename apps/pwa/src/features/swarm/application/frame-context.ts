import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { SwarmFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSwarmFeature` liefert. */
export const SwarmFrameContext = createContext<SwarmFrame | null>(null);

export function useSwarmFrame(): SwarmFrame {
  const frame = useContext(SwarmFrameContext);
  if (!frame) throw new Error("swarm not wired");
  return frame;
}
