import { useState } from "preact/hooks";
import type { EvalSeriesSummary } from "@ancientvoid/contracts";
import { Button, Select } from "../../../shared/ui/index.ts";
import { useHarnessResults } from "../application/use-harness-results.ts";
import { rank, type Result } from "../domain/harness-ranking.ts";
import { tEvaluation } from "../i18n.ts";

const boardName = "Harness Leaderboard";
function localRows(summary: EvalSeriesSummary | null): Result[] {
  if (!summary?.consistent) return [];
  return summary.rows.filter((row) => row.task !== "gesamt").map(({ arm, task, n, metrics, setup }) => ({
    harness: setup?.adapter ?? arm, model: setup?.model ?? "—", effort: "—", version: setup ? setup.version + " · " + arm : summary.series,
    benchmark: task, sample: task, n, quality: 1 - metrics.failure.mean,
    cost: metrics.costUsd.mean, seconds: metrics.wallMs.mean / 1000,
  }));
}

export function HarnessComparison({ summary }: { summary: EvalSeriesSummary | null }) {
  const { load, choose, adapters, error, busy, setError, snapshot } = useHarnessResults();
  const [local, setLocal] = useState(false);
  const [available, setAvailable] = useState(false);
  const [task, setTask] = useState("");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [weights, setWeights] = useState([60, 25, 15]);
  const rows = local ? localRows(summary) : snapshot?.rows ?? [];
  const options = (key: "benchmark" | "model" | "effort") => [...new Set(rows.map((r) => r[key]))].sort().map((value) => ({ value, label: value }));
  const tasks = options("benchmark");
  const selected = tasks.some((o) => o.value === task) ? task : tasks[0]?.value;
  const filtered = rows.filter((r) => r.benchmark === selected && (
    ((!available || adapters.includes(r.harness)) && (!model || r.model === model) && (!effort || r.effort === effort))));
  const ranked = local && filtered.some((r) => r.model === "—") ? [] : rank(filtered, weights);
  const labels = tEvaluation("evaluation.harness_axes").split("|");
  const all = { value: "", label: tEvaluation("evaluation.harness_all") };
  const maxCost = Math.max(0.001, ...filtered.map((row) => row.cost ?? 0));
  const results = ranked.length ? ranked : filtered;
  const clear = () => { setModel(""); setEffort(""); setTask(""); setError(""); };

  return <section class="harness-comparison">
    <label><input type="checkbox" checked={local} onChange={() => { clear(); setLocal(!local); }} /> {tEvaluation("evaluation.harness_local")}</label>
    {!local && <>
      <a href="https://huggingface.co/buckets/harness-hub/harness-leaderboard/tree/results" target="_blank" rel="noreferrer">{boardName}</a>
      <label>{tEvaluation("evaluation.harness_upload")}
        <input type="file" accept=".csv,.gz" disabled={busy} onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (!file) return;
          void load(file, clear);
        }} />
      </label>
      {snapshot && <small>{snapshot.source} · {snapshot.date}</small>}
      <label><input type="checkbox" checked={available} onChange={() => setAvailable(!available)} /> {tEvaluation("evaluation.harness_available")}</label>
    </>}
    {error && <p role="alert">{error}</p>}
    {tasks.length > 0 && <Select label={labels[3]} options={tasks} value={selected ?? ""} onChange={setTask} />}
    {rows.length > 0 && <>
      <Select label={labels[4]} options={[all, ...options("model")]} value={model} onChange={setModel} />
      <Select label={labels[5]} options={[all, ...options("effort")]} value={effort} onChange={setEffort} />
    </>}
    {weights.map((value, i) => <label key={i}>{labels[i]} · {value}
      <input type="range" min="0" max="100" value={value} onInput={(e) => setWeights(weights.map((w, j) => i === j ? e.currentTarget.valueAsNumber : w))} />
    </label>)}
    <p class="dim">{tEvaluation("evaluation.harness_method")}</p>
    {ranked.length === 0 || ranked[0].score === ranked[1].score
      ? <p role="status">{tEvaluation("evaluation.harness_unclear")}</p>
      : <strong>{tEvaluation("evaluation.harness_pick")} · {ranked[0].harness} · {ranked[0].model} · {ranked[0].effort}</strong>}
    {results.length > 0 && <>
      <svg viewBox="0 0 320 125" role="img" aria-label={labels[1] + " / " + labels[0]}>
        <path d="M12 5V108H310" fill="none" stroke="currentColor" />
        {results.map((r) => r.cost !== null && <circle cx={16 + 284 * r.cost / maxCost} cy={102 - 94 * r.quality} r="4" fill="var(--accent)">
          <title>{r.harness} · {r.model} · {r.effort}</title>
        </circle>)}
        <text x="12" y="122" font-size="10" fill="currentColor">0 → {maxCost.toFixed(3)} $</text>
      </svg>
      <div class="stat-scroll"><table>
        <thead><tr>{[labels[6], labels[4], labels[5], "n", labels[0], labels[8], "$", "s", labels[7], ""].map((text) => <th>{text}</th>)}</tr></thead>
        <tbody>{results.map((r, i) => <tr>
          <th>{r.harness} · {r.version}</th><td>{r.model}</td><td>{r.effort}</td><td>{r.n}</td>
          <td>{(100 * r.quality).toFixed(1)}%</td>
          <td>{r.standardError == null ? "—" : (100 * r.standardError).toFixed(1) + "%"}</td>
          <td>{r.cost?.toFixed(4) ?? "—"}</td><td>{r.seconds?.toFixed(1) ?? "—"}</td>
          <td>{ranked[i] ? (100 * ranked[i].score).toFixed(2) : "—"}</td>
          <td>{!local && adapters.includes(r.harness) && <Button onClick={() => void choose(r)}>{tEvaluation("evaluation.harness_start")}</Button>}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
