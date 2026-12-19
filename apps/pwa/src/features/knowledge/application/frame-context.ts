import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { KnowledgeFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createKnowledgeFeature` liefert. */
export const KnowledgeFrameContext = createContext<KnowledgeFrame | null>(null);

export function useKnowledgeFrame(): KnowledgeFrame {
  const frame = useContext(KnowledgeFrameContext);
  if (!frame) throw new Error("knowledge not wired");
  return frame;
}
