import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { CodeFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createCodeFeature` liefert. */
export const CodeFrameContext = createContext<CodeFrame | null>(null);

export function useCodeFrame(): CodeFrame {
  const frame = useContext(CodeFrameContext);
  if (!frame) throw new Error("code not wired");
  return frame;
}
