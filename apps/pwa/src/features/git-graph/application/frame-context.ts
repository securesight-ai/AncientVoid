import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { GitGraphFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createGitGraphFeature` liefert. */
export const GitGraphFrameContext = createContext<GitGraphFrame | null>(null);

export function useGitGraphFrame(): GitGraphFrame {
  const frame = useContext(GitGraphFrameContext);
  if (!frame) throw new Error("git-graph not wired");
  return frame;
}
