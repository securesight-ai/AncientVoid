import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { StatusFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createStatusFeature` liefert. */
export const StatusFrameContext = createContext<StatusFrame | null>(null);

export function useStatusFrame(): StatusFrame {
  const frame = useContext(StatusFrameContext);
  if (!frame) throw new Error("status not wired");
  return frame;
}
