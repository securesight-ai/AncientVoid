import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { GraphFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createGraphFeature` liefert. */
export const GraphFrameContext = createContext<GraphFrame | null>(null);

export function useGraphFrame(): GraphFrame {
  const frame = useContext(GraphFrameContext);
  if (!frame) throw new Error("graph not wired");
  return frame;
}
