import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { MediaFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createMediaFeature` liefert. */
export const MediaFrameContext = createContext<MediaFrame | null>(null);

export function useMediaFrame(): MediaFrame {
  const frame = useContext(MediaFrameContext);
  if (!frame) throw new Error("media not wired");
  return frame;
}
