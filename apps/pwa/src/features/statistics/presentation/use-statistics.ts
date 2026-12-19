import type { AiMetricsReport, StatisticsReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "../application/frame-context.ts";

/** Report zum Schnitt und die Metrik-Quellen im Takt. */
export function useStatistics(project: string, host: string, harness: string, since: string | undefined) {
  const statisticsFrame = useStatisticsFrame();
  const { api } = statisticsFrame;
  const [report, setReport] = useState<StatisticsReport | null>(null);
  const [ai, setAi] = useState<AiMetricsReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    // BUG-0269: den vorigen Report halten — `setReport(null)` nahm bei jedem Schnittwechsel
    // die ganze Seite vom Baum (Loading-Flackern), und im Remount-Rennen ging soeben
    // getroffene Auswahl verloren. Laden ohne Netz bleibt beim Fehler-EmptyState.
    api
      .statistics({
        ...(project ? { project } : {}),
        ...(host ? { host } : {}),
        ...(harness ? { harness } : {}),
        ...(since ? { since } : {}),
      })
      .then(r => {
        if (alive) {
          setReport(r);
          setError("");
        }
      })
      .catch(err => {
        if (alive) setError(err instanceof Error ? err.message : "Statistik nicht erreichbar");
      });
    return () => {
      alive = false;
    };
  }, [project, host, harness, since]);

  // T66.2: Aimetrics unverändert einbetten — Poll im Report-Intervall.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const res = await api.aimetrics();
        if (!alive) return;
        setAi(res);
        timer = setTimeout(poll, Math.max(2, res.intervalSec) * 1000);
      } catch {
        if (!alive) return;
        timer = setTimeout(poll, 10_000);
      }
    };
    void poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return { report, ai, error };
}
