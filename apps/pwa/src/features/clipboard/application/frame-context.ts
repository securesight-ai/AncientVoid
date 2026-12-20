import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ClipboardFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createClipboardFeature` liefert. */
export const ClipboardFrameContext = createContext<ClipboardFrame | null>(null);

export function useClipboardFrame(): ClipboardFrame {
  const frame = useContext(ClipboardFrameContext);
  if (!frame) throw new Error("clipboard not wired");
  return frame;
}
