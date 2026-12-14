import type { GraphDiagnosis, GraphReport } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import type { GraphApi } from "../application/ports.ts";

/** Graph laden und auf Wunsch prüfen. */
export function useGraphData(api: GraphApi, target: string) {
  const [report, setReport] = useState<GraphReport | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [diag, setDiag] = useState<GraphDiagnosis | null>(null);
  const [diagErr, setDiagErr] = useState("");
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let alive = true;
    setReport(null);
    setLoadErr("");
    setDiag(null);
    setDiagErr("");
    api
      .graph(target)
      .then((r) => {
        if (alive) setReport(r);
      })
      .catch((e: unknown) => {
        if (alive) setLoadErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [api, target]);

  const runCheck = () => {
    if (checking || !report) return;
    setChecking(true);
    setDiagErr("");
    api
      .graphDiagnose(target)
      .then((d) => {
        setDiag(d);
        setChecking(false);
      })
      .catch((e: unknown) => {
        setDiagErr(e instanceof Error ? e.message : String(e));
        setChecking(false);
      });
  };

  return { report, loadErr, diag, diagErr, checking, runCheck };
}
