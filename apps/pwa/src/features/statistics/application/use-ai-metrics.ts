import type { AiMetricsReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";

const REFRESH_FALLBACK_MS = 10_000;

/** EPIC-P59: Metrik-Report im Takt des Reports; bei Fehlern bleiben die letzten Daten stehen (`stale`, K10). */
export function useAiMetrics() {
  const statisticsFrame = useStatisticsFrame();
  const [report, setReport] = useState<AiMetricsReport | null>(null);
  const [stale, setStale] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (ms: number) => {
      timer = setTimeout(poll, ms);
    };
    const poll = async () => {
      try {
        const res = await statisticsFrame.api.aimetrics();
        if (!alive) return;
        setReport(res);
        setStale(false);
        schedule(Math.max(2, res.intervalSec) * 1000);
      } catch {
        if (!alive) return;
        setStale(true);
        schedule(REFRESH_FALLBACK_MS);
      }
      if (alive) setTick((t) => t + 1);
    };
    void poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);
  return { report, stale };
}
