import { useEffect, useState } from "preact/hooks";
import type { EntireTrails } from "@ancientvoid/contracts";
import { remoteHost, type HubApi } from "../../shared/api.ts";
import { t } from "../../shared/i18n/index.ts";
import { bandKey, type TimelineLoad } from "./trail-model.ts";

/**
 * ADR-0130 / AC-P91-8: Entire lädt neben dem Graphen, nie vor ihm. „Nicht
 * verbunden“ ist ein Zustand mit Satz, kein Fehler.
 */
export type EntireView =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; report: EntireTrails; timelines: ReadonlyMap<string, TimelineLoad> };

/** Gleichzeitige Timeline-Abfragen; jede startet im Hub einen CLI-Aufruf. */
export const ENTIRE_PARALLEL = 3;

export function entireFailure(error: unknown): string {
  return `${t("git-graph.entire_not_connected")}: ${error instanceof Error ? error.message : String(error)}`;
}

/** Erst die Trails, dann je Branch die Timeline; jeder Zwischenstand geht an `emit`. */
export async function loadEntire(api: Pick<HubApi, "entireTrails" | "entireTimeline">, target: string, emit: (view: EntireView) => void, alive: () => boolean): Promise<void> {
  let report;
  try {
    report = await api.entireTrails(target);
  } catch (error) {
    if (alive()) emit({ status: "unavailable", message: entireFailure(error) });
    return;
  }
  if (!alive()) return;
  if (!report.ok) return emit({ status: "unavailable", message: report.message });
  const ready = report;
  const jobs = ready.trails.flatMap((trail) => trail.changes.map((change) => ({ trail: trail.number, branch: change.branch })));
  const timelines = new Map<string, TimelineLoad>(jobs.map((job) => [bandKey(job.trail, job.branch), { state: "loading" }]));
  const publish = () => emit({ status: "ready", report: ready, timelines: new Map(timelines) });
  publish();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length && alive()) {
      const job = jobs[next++]!;
      let load: TimelineLoad;
      try {
        const timeline = await api.entireTimeline(target, job.trail, job.branch);
        load = timeline.ok ? { state: "ready", timeline } : { state: "failed", message: timeline.message };
      } catch (error) {
        load = { state: "failed", message: entireFailure(error) };
      }
      if (!alive()) return;
      timelines.set(bandKey(job.trail, job.branch), load);
      publish();
    }
  };
  await Promise.all(Array.from({ length: Math.min(ENTIRE_PARALLEL, jobs.length) }, worker));
}

export function useEntireTrails(api: HubApi, target: string, hostId: string | null): EntireView {
  const [state, setState] = useState<{ key: string; view: EntireView }>({ key: "", view: { status: "loading" } });
  const remote = remoteHost(hostId) !== null;
  const key = `${hostId ?? ""}|${target}`;
  useEffect(() => {
    // ADR-0130 Punkt 8: über die Flotte ist Entire nicht erreichbar — gar nicht erst fragen.
    if (remote) return;
    let alive = true;
    setState({ key, view: { status: "loading" } });
    void loadEntire(api, target, (view) => setState({ key, view }), () => alive);
    return () => {
      alive = false;
    };
  }, [api, target, key, remote]);
  if (remote) return { status: "unavailable", message: t("git-graph.entire_remote") };
  // Nach einem Zielwechsel nie den Stand des vorigen Ziels zeigen.
  return state.key === key ? state.view : { status: "loading" };
}
