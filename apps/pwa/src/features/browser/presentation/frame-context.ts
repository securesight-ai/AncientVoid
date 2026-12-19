import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { BrowserFrame } from "../application/frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createBrowserFeature` liefert. */
export const BrowserFrameContext = createContext<BrowserFrame | null>(null);

export function useBrowserFrame(): BrowserFrame {
  const frame = useContext(BrowserFrameContext);
  if (!frame) throw new Error("browser not wired");
  return frame;
}
