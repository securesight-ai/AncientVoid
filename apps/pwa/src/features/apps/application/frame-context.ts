import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { AppsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createAppsFeature` liefert. */
export const AppsFrameContext = createContext<AppsFrame | null>(null);

export function useAppsFrame(): AppsFrame {
  const frame = useContext(AppsFrameContext);
  if (!frame) throw new Error("apps not wired");
  return frame;
}
