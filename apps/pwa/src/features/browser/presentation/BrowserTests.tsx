import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { BrowserTestRun } from "@ancientvoid/contracts";
import { useBrowserFrame } from "../application/frame-context.ts";
import { EXAMPLE_TEST, TEST_STATE_LABEL, parseTestCase } from "../domain/model.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { tBrowser } from "../i18n.ts";

export function BrowserTests({ sessionId, online }: { sessionId: string; online: boolean }) {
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
  return (
    <div data-testid="browser-tests">
      <div class="dim file-note">{tBrowser("browser.registered_steps")}</div>
      <textarea
        class="browser-test-editor mono"
        aria-label={tBrowser("browser.test_case_json")}
        rows={10}
        spellcheck={false}
        value={text}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
      />
      {error && (
        <div class="files-error" role="alert">
          {error}
        </div>
      )}
      <Button disabled={!online} data-testid="browser-test-start" onClick={start}>
        {tBrowser("browser.start_test")}
      </Button>
      <ul class="browser-runs">
        {runs.map((r) => (
          <li key={r.id} data-testid="browser-run" data-state={r.state}>
            <strong>{r.name}</strong> · <span class={`run-${r.state}`}>{TEST_STATE_LABEL[r.state]}</span>{" "}
            <span class="dim">({r.viewport})</span>
            {r.state === "running" && (
              <Chip onClick={() => api.browserAbortTest(sessionId, r.id).then(load)}>{t("common.cancel")}</Chip>
            )}
            {r.note && <div class="dim">{r.note}</div>}
            <ol class="dim">
              {r.steps.map((s) => (
                <li key={s.index}>
                  {s.ok ? "✓" : "✗"} {s.type}
                  {s.detail ? ` — ${s.detail}` : ""}
                </li>
              ))}
            </ol>
            {r.artifact && (
              <Chip
                onClick={async () =>
                  setArtifact({
                    runId: r.id,
                    url: await api.browserBlobUrl(`/api/sessions/${sessionId}/browser/tests/${r.id}/artifact`),
                  })
                }
              >
                {tBrowser("browser.screenshot")}
              </Chip>
            )}
            {artifact?.runId === r.id && <img class="file-media" src={artifact.url} alt={`Screenshot von ${r.name}`} />}
          </li>
        ))}
        {runs.length === 0 && <li class="dim">{tBrowser("browser.no_runs")}</li>}
      </ul>
    </div>
  );
}
