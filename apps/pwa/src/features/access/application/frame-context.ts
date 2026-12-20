import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { AccessFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createAccessFeature` liefert. */
export const AccessFrameContext = createContext<AccessFrame | null>(null);

export function useAccessFrame(): AccessFrame {
  const frame = useContext(AccessFrameContext);
  if (!frame) throw new Error("access not wired");
  return frame;
}
