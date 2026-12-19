import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { NyxFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createNyxFeature` liefert. */
export const NyxFrameContext = createContext<NyxFrame | null>(null);

export function useNyxFrame(): NyxFrame {
  const frame = useContext(NyxFrameContext);
  if (!frame) throw new Error("nyx not wired");
  return frame;
}
