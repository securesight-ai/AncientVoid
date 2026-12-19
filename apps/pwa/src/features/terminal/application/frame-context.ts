import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { TerminalFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createTerminalFeature` liefert. */
export const TerminalFrameContext = createContext<TerminalFrame | null>(null);

export function useTerminalFrame(): TerminalFrame {
  const frame = useContext(TerminalFrameContext);
  if (!frame) throw new Error("terminal not wired");
  return frame;
}
