import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { DesktopFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createDesktopFeature` liefert. */
export const DesktopFrameContext = createContext<DesktopFrame | null>(null);

export function useDesktopFrame(): DesktopFrame {
  const frame = useContext(DesktopFrameContext);
  if (!frame) throw new Error("desktop not wired");
  return frame;
}
