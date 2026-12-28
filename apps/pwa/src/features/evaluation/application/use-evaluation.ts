import { useEffect, useState } from "preact/hooks";
import type { EvalLaunchList, EvalSeriesList, EvalSeriesSummary } from "@ancientvoid/contracts";
import { useEvaluationFrame } from "./frame-context.ts";

const RUNNING_POLL_MS = 4_000;

/** Die Auswertungsseite: Serien, Projekte, Läufe und die Zusammenfassung der gewählten Serie. */
export function useEvaluation() {
  const { api } = useEvaluationFrame();
  const [list, setList] = useState<EvalSeriesList | null>(null);
  const [projectNames, setProjectNames] = useState<Record<string, string>>({});
  const [repo, setRepo] = useState("");
  const [selectedSeries, setSelectedSeries] = useState("");
  const [summary, setSummary] = useState<EvalSeriesSummary | null>(null);
  const [listError, setListError] = useState(false);
  const [projectsError, setProjectsError] = useState(false);
  const [summaryError, setSummaryError] = useState(false);
  const [worker, setWorker] = useState<EvalLaunchList | null>(null);
  const [workerError, setWorkerError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [launchError, setLaunchError] = useState(false);
  const isRunning = worker?.runs.some(({ state }) => state === "running" || state === "queued") ?? false;

  useEffect(() => {
    let current = true;
    const refresh = async () => {
      const [launches, series] = await Promise.allSettled([
        api.evaluationRuns(),
        isRunning ? api.evaluationSeries() : Promise.resolve(null),
      ]);
      if (!current) return;
      if (series.status === "fulfilled" && series.value) setList(series.value);
      if (launches.status === "fulfilled") {
        setWorker(launches.value);
        setWorkerError(false);
      } else {
        setWorkerError(true);
      }
    };
    void refresh();
    const timer = isRunning ? window.setInterval(() => void refresh(), RUNNING_POLL_MS) : undefined;
    return () => { current = false; if (timer !== undefined) clearInterval(timer); };
  }, [api, isRunning]);

  useEffect(() => {
    let current = true;
    api.evaluationSeries().then((value) => {
      if (!current) return;
      setList(value);
      setRepo(value.series.find((entry) => entry.repo)?.repo ?? "");
    }).catch(() => { if (current) setListError(true); });
    api.projects().then(({ projects, warnings }) => {
      if (!current) return;
      setProjectNames(Object.fromEntries(projects.map(({ path, name }) => [path, name])));
      setProjectsError(warnings.length > 0);
    }).catch(() => { if (current) setProjectsError(true); });
    return () => { current = false; };
  }, [api]);

  const seriesInRepo = list?.series.filter((entry) => (entry.repo ?? "") === repo) ?? [];
  const series = seriesInRepo.some((entry) => entry.series === selectedSeries) ? selectedSeries : seriesInRepo.at(-1)?.series;
  const seriesRuns = seriesInRepo.find((entry) => entry.series === series)?.runs;
  useEffect(() => {
    if (!series) return;
    let current = true;
    api.evaluationSummary(series, repo || undefined)
      .then((value) => { if (current) setSummary(value); })
      .catch(() => { if (current) setSummaryError(true); });
    return () => { current = false; };
  }, [api, series, repo, seriesRuns]);

  const launch = async (preset: string | undefined) => {
    if (!preset || !worker) return;
    setStarting(true);
    setLaunchError(false);
    try {
      const pending = await api.startEvaluation(preset, isRunning);
      setWorker({ presets: worker.presets, runs: [...worker.runs, pending] });
      setSelectedSeries(pending.series);
    } catch {
      setLaunchError(true);
    } finally {
      setStarting(false);
    }
  };

  return {
    list, projectNames, repo, setRepo, setSelectedSeries, summary, setSummary, listError, projectsError,
    summaryError, setSummaryError, worker, workerError, starting, launchError, setLaunchError, isRunning,
    seriesInRepo, series, launch,
  };
}
