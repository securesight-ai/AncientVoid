import { useEffect, useMemo, useState } from "preact/hooks";
import type { GitGraphReport } from "@ancientvoid/contracts";
import { useGitGraphFrame } from "./frame-context.ts";

/** Lädt den Git-Graphen eines Ziels; ein neues Ziel oder ein anderer Host setzt Bericht und Fehler zurück. */
export function useGitGraph(target: string, hostId: string | null) {
  const gitGraphFrame = useGitGraphFrame();
  const api = useMemo(() => gitGraphFrame.apiFor(hostId), [hostId]);
  const [report, setReport] = useState<GitGraphReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setReport(null);
    setError("");
    api
      .gitGraph(target)
      .then((r) => {
        if (alive) setReport(r);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [api, target]);

  return { api, report, error };
}
