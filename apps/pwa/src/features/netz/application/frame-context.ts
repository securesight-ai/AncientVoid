import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { NetzFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createNetzFeature` liefert. */
export const NetzFrameContext = createContext<NetzFrame | null>(null);

export function useNetzFrame(): NetzFrame {
  const frame = useContext(NetzFrameContext);
  if (!frame) throw new Error("netz not wired");
  return frame;
}
