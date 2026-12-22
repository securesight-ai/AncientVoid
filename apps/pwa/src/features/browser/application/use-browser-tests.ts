import { useEffect, useState } from "preact/hooks";
import type { BrowserTestRun } from "@ancientvoid/contracts";
import { useBrowserFrame } from "./frame-context.ts";
import { EXAMPLE_TEST, parseTestCase } from "../domain/model.ts";

/** Testläufe der Session (Poll alle 1,5 s), Start, Abbruch und Screenshot-Artefakt. */
export function useBrowserTests(sessionId: string) {
  const { api } = useBrowserFrame();
  const [runs, setRuns] = useState<BrowserTestRun[]>([]);
  const [text, setText] = useState(EXAMPLE_TEST);
  const [error, setError] = useState("");
  const [artifact, setArtifact] = useState<{ runId: string; url: string } | null>(null);
  const load = () => api.browserTests(sessionId).then((r) => setRuns(r.runs)).catch(() => undefined);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (navigator.onLine) void load();
    }, 1500);
    return () => clearInterval(timer);
  }, [sessionId]);
  useEffect(
    () => () => {
      if (artifact) URL.revokeObjectURL(artifact.url);
    },
    [artifact],
  );

  const start = async () => {
    const parsed = parseTestCase(text);
    if (!parsed.ok) return setError(parsed.error);
    setError("");
    try {
      await api.browserRunTest(sessionId, parsed.test);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start fehlgeschlagen");
    }
  };
  const abort = (runId: string) => api.browserAbortTest(sessionId, runId).then(load);
  const showArtifact = async (runId: string) =>
    setArtifact({ runId, url: await api.browserBlobUrl(`/api/sessions/${sessionId}/browser/tests/${runId}/artifact`) });
  return { runs, text, setText, error, artifact, start, abort, showArtifact };
}
