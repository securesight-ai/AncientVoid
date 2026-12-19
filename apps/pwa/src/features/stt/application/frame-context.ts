import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { SttFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSttFeature` liefert. */
export const SttFrameContext = createContext<SttFrame | null>(null);

export function useSttFrame(): SttFrame {
  const frame = useContext(SttFrameContext);
  if (!frame) throw new Error("stt not wired");
  return frame;
}
