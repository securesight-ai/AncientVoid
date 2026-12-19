import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ForgeFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createForgeFeature` liefert. */
export const ForgeFrameContext = createContext<ForgeFrame | null>(null);

export function useForgeFrame(): ForgeFrame {
  const frame = useContext(ForgeFrameContext);
  if (!frame) throw new Error("forge not wired");
  return frame;
}
