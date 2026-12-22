import type { StatisticsReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";
import { sinceOf, type Period } from "../domain/state.ts";

/** T56.4: derselbe Schnitt in einem zweiten Zeitraum; `null` solange er lädt oder fehlschlug. */
export function useCompareReport(project: string, host: string, harness: string, period: Period) {
  const statisticsFrame = useStatisticsFrame();
  const [other, setOther] = useState<StatisticsReport | null>(null);
  useEffect(() => {
    let alive = true;
    setOther(null);
    statisticsFrame.api
      .statistics({
        ...(project ? { project } : {}),
        ...(host ? { host } : {}),
        ...(harness ? { harness } : {}),
        ...(sinceOf(period) ? { since: sinceOf(period) } : {}),
      })
      .then(r => {
        if (alive) setOther(r);
      })
      .catch(() => {
        if (alive) setOther(null);
      });
    return () => {
      alive = false;
    };
  }, [project, host, harness, period]);
  return other;
}
