import { t } from "../../../shared/i18n/index.ts";
import { useBrowserTests } from "../application/use-browser-tests.ts";
import { TEST_STATE_LABEL } from "../domain/model.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { tBrowser } from "../i18n.ts";

export function BrowserTests({ sessionId, online }: { sessionId: string; online: boolean }) {
  const { runs, text, setText, error, artifact, start, abort, showArtifact } = useBrowserTests(sessionId);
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
              <Chip onClick={() => abort(r.id)}>{t("common.cancel")}</Chip>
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
                onClick={() => showArtifact(r.id)}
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
