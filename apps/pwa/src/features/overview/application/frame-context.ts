import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { OverviewFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createOverviewFeature` liefert. */
export const OverviewFrameContext = createContext<OverviewFrame | null>(null);

export function useOverviewFrame(): OverviewFrame {
  const frame = useContext(OverviewFrameContext);
  if (!frame) throw new Error("overview not wired");
  return frame;
}
