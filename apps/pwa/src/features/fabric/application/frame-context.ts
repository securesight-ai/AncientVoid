import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { FabricFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createFabricFeature` liefert. */
export const FabricFrameContext = createContext<FabricFrame | null>(null);

export function useFabricFrame(): FabricFrame {
  const frame = useContext(FabricFrameContext);
  if (!frame) throw new Error("fabric not wired");
  return frame;
}
