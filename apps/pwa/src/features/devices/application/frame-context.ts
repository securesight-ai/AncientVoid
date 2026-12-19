import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { DevicesFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createDevicesFeature` liefert. */
export const DevicesFrameContext = createContext<DevicesFrame | null>(null);

export function useDevicesFrame(): DevicesFrame {
  const frame = useContext(DevicesFrameContext);
  if (!frame) throw new Error("devices not wired");
  return frame;
}
