import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ComposerFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createComposerFeature` liefert. */
export const ComposerFrameContext = createContext<ComposerFrame | null>(null);

export function useComposerFrame(): ComposerFrame {
  const frame = useContext(ComposerFrameContext);
  if (!frame) throw new Error("composer not wired");
  return frame;
}
