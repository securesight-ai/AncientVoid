import { useState } from "preact/hooks";
import { useEvaluationFrame } from "./frame-context.ts";
import { tEvaluation } from "../i18n.ts";
import type { Result } from "../domain/harness-ranking.ts";

export function useHarnessResults() {
  const { shell } = useEvaluationFrame();
  const [snapshot, setSnapshot] = useState(shell.readSnapshot);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const adapters = shell.available();
  async function load(file: File, clear: () => void) {
    setBusy(true);
    try { setSnapshot(await shell.importSnapshot(file)); clear(); }
    catch { setError(tEvaluation("evaluation.harness_error")); }
    finally { setBusy(false); }
  }
  async function choose(row: Result) {
    setError("");
    try { await shell.choose(row.harness, row.model, row.effort === "default" ? "" : row.effort); }
    catch { setError(tEvaluation("evaluation.harness_missing")); }
  }
  return { load, choose, adapters, error, busy, setError, snapshot };
}
