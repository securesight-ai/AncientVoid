import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ReleaseNotesFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createReleaseNotesFeature` liefert. */
export const ReleaseNotesFrameContext = createContext<ReleaseNotesFrame | null>(null);

export function useReleaseNotesFrame(): ReleaseNotesFrame {
  const frame = useContext(ReleaseNotesFrameContext);
  if (!frame) throw new Error("release-notes not wired");
  return frame;
}
