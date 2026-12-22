import type { HostMetricRange, HostMetricsDetail, HostMetricsHistory, HostMetricsReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";

const POLL_MS = 5_000;
const HISTORY_POLL_MS = 60_000;

/** Abfrage im Takt; bei Ausfall bleibt der letzte Stand stehen (K10). */
function usePoll<T>(load: () => Promise<T>, ms: number, deps: readonly unknown[]): { data: T | null; stale: boolean } {
  const [state, setState] = useState<{ data: T | null; stale: boolean }>({ data: null, stale: false });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState({ data: null, stale: false });
    const tick = async () => {
      try {
        const data = await load();
        if (alive) setState({ data, stale: false });
      } catch {
        if (alive) setState((s) => ({ ...s, stale: true }));
      }
      if (alive) timer = setTimeout(tick, ms);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, deps);
  return state;
}

/** Übersicht aller Hosts samt Summenverlauf im gewählten Bereich (EPIC-P81 T81.10). */
export function useHostOverview(range: HostMetricRange) {
  const { api } = useStatisticsFrame();
  const { data: report, stale } = usePoll<HostMetricsReport>(() => api.hostMetrics(), POLL_MS, []);
  const ids = report?.hosts.map((h) => h.id).join("\n") ?? "";
  const { data: histories } = usePoll<(HostMetricsHistory | null)[]>(
    () => Promise.all(ids === "" ? [] : ids.split("\n").map((id) => api.hostMetricsHistory(id, range).catch(() => null))),
    HISTORY_POLL_MS,
    [ids, range],
  );
  return { report, stale, histories };
}

/** Detailstand eines Hosts. */
export function useHostDetail(id: string) {
  const { api } = useStatisticsFrame();
  return usePoll<HostMetricsDetail>(() => api.hostMetricsDetail(id), POLL_MS, [id]);
}

/** Verlauf einer Kennzahl des Hosts im Bereich. */
export function useHostHistory(id: string, range: HostMetricRange, key: string) {
  const { api } = useStatisticsFrame();
  return usePoll<HostMetricsHistory>(() => api.hostMetricsHistory(id, range, key), HISTORY_POLL_MS, [id, range, key]).data;
}
