import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { FleetFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createFleetFeature` liefert. */
export const FleetFrameContext = createContext<FleetFrame | null>(null);

export function useFleetFrame(): FleetFrame {
  const frame = useContext(FleetFrameContext);
  if (!frame) throw new Error("fleet not wired");
  return frame;
}
