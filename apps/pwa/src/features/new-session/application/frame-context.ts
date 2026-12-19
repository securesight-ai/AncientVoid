import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { NewSessionFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createNewSessionFeature` liefert. */
export const NewSessionFrameContext = createContext<NewSessionFrame | null>(null);

export function useNewSessionFrame(): NewSessionFrame {
  const frame = useContext(NewSessionFrameContext);
  if (!frame) throw new Error("new-session not wired");
  return frame;
}
