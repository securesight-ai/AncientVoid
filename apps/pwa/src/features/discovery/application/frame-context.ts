import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { DiscoveryFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createDiscoveryFeature` liefert. */
export const DiscoveryFrameContext = createContext<DiscoveryFrame | null>(null);

export function useDiscoveryFrame(): DiscoveryFrame {
  const frame = useContext(DiscoveryFrameContext);
  if (!frame) throw new Error("discovery not wired");
  return frame;
}
