import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { StatisticsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createStatisticsFeature` liefert. */
export const StatisticsFrameContext = createContext<StatisticsFrame | null>(null);

export function useStatisticsFrame(): StatisticsFrame {
  const frame = useContext(StatisticsFrameContext);
  if (!frame) throw new Error("statistics not wired");
  return frame;
}
