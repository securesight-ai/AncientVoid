import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { EvaluationFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createEvaluationFeature` liefert. */
export const EvaluationFrameContext = createContext<EvaluationFrame | null>(null);

export function useEvaluationFrame(): EvaluationFrame {
  const frame = useContext(EvaluationFrameContext);
  if (!frame) throw new Error("evaluation not wired");
  return frame;
}
