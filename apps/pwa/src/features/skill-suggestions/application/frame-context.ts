import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { SkillSuggestionsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSkillSuggestionsFeature` liefert. */
export const SkillSuggestionsFrameContext = createContext<SkillSuggestionsFrame | null>(null);

export function useSkillSuggestionsFrame(): SkillSuggestionsFrame {
  const frame = useContext(SkillSuggestionsFrameContext);
  if (!frame) throw new Error("skill-suggestions not wired");
  return frame;
}
