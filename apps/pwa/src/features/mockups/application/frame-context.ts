import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { MockupsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createMockupsFeature` liefert. */
export const MockupsFrameContext = createContext<MockupsFrame | null>(null);

export function useMockupsFrame(): MockupsFrame {
  const frame = useContext(MockupsFrameContext);
  if (!frame) throw new Error("mockups not wired");
  return frame;
}
