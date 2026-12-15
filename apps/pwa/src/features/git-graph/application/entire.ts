import type { EntireCheckpoint, EntireTrails } from "@ancientvoid/contracts";
import { bandKey, isQueryableCheckpoint, type TimelineLoad } from "../domain/trail-model.ts";
import type { GitGraphApiPort } from "./ports.ts";
import { tGitGraph } from "../i18n.ts";

/**
 * ADR-0132 / AC-P91-8: Entire lädt neben dem Graphen, nie vor ihm. „Nicht
 * verbunden“ ist ein Zustand mit Satz, kein Fehler.
 */
export type EntireView =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; report: EntireTrails; timelines: ReadonlyMap<string, TimelineLoad> };

/** Gleichzeitige Timeline-Abfragen; jede startet im Hub einen CLI-Aufruf. */
export const ENTIRE_PARALLEL = 3;

function entireFailure(error: unknown): string {
  return `${tGitGraph("git-graph.entire_not_connected")}: ${error instanceof Error ? error.message : String(error)}`;
}

/** Erst die Trails, dann je Branch die Timeline; jeder Zwischenstand geht an `emit`. */
export async function loadEntire(api: Pick<GitGraphApiPort, "entireTrails" | "entireTimeline">, target: string, emit: (view: EntireView) => void, alive: () => boolean): Promise<void> {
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

/**
 * EPIC-P91 T91.11: Details eines Checkpoints. Agent, Modell und Token kommen von
 * Entire; die Dateien aus dem Git-Graph-Commit. Eine Zusammenfassung liefert die
 * CLI nicht (ADR-0132) — hier wird keine erfunden.
 */
export type CheckpointState =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; checkpoint: EntireCheckpoint };

/** Fragt nur nach, wenn die ID die vereinbarte Form hat und das Ziel auf diesem Hub liegt. */
export async function loadCheckpoint(api: Pick<GitGraphApiPort, "entireCheckpoint">, target: string, id: string, remote: boolean): Promise<CheckpointState> {
  if (!isQueryableCheckpoint(id)) return { status: "unavailable", message: tGitGraph("git-graph.checkpoint_unqueryable") };
  if (remote) return { status: "unavailable", message: tGitGraph("git-graph.entire_remote") };
  try {
    const result = await api.entireCheckpoint(target, id);
    return result.ok ? { status: "ready", checkpoint: result } : { status: "unavailable", message: result.message };
  } catch (error) {
    return { status: "unavailable", message: entireFailure(error) };
  }
}
