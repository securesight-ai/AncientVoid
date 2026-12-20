import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { TeamFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createTeamFeature` liefert. */
export const TeamFrameContext = createContext<TeamFrame | null>(null);

export function useTeamFrame(): TeamFrame {
  const frame = useContext(TeamFrameContext);
  if (!frame) throw new Error("team not wired");
  return frame;
}
