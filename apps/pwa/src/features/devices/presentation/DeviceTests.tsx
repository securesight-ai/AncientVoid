import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { useDeviceTests } from "../application/use-device-tests.ts";
import { EXAMPLE_TEST, TEST_STATE_LABEL } from "../domain/device-model.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { tDevices } from "../i18n.ts";

export function Tests({ serial, online }: { serial: string; online: boolean }) {
  const { runs, error, artifact, start, abort, showArtifact } = useDeviceTests(serial);
  const [text, setText] = useState(EXAMPLE_TEST.replace('"emulator-5554"', JSON.stringify(serial)));
  return (
    <div  data-testid="device-tests">
      <div class="dim file-note">{tDevices("devices.registered_steps")}</div>
      <textarea class="browser-test-editor mono" aria-label={tDevices("devices.device_test_json")} rows={10} spellcheck={false} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      {error && <div class="files-error" role="alert">{error}</div>}
      <Button disabled={!online} data-testid="device-test-start" onClick={() => void start(text)}>{tDevices("devices.start_test")}</Button>
      <ul class="browser-runs">
        {runs.map((r) => (
          <li key={r.id} data-testid="device-run" data-state={r.state}>
            <strong>{r.name}</strong> · <span class={`run-${r.state}`}>{TEST_STATE_LABEL[r.state]}</span>
            {r.state === "running" && <Chip onClick={() => abort(r.id)}>{t("common.cancel")}</Chip>}
            {r.note && <div class="dim">{r.note}</div>}
            <div class="dim">{tDevices("devices.api")} {String(r.env.apiVersion ?? "?")} · {r.env.resolution ? `${(r.env.resolution as { width: number; height: number }).width}×${(r.env.resolution as { width: number; height: number }).height}` : "?"} · {String(r.env.avdName ?? "?")}</div>
            <ol class="dim">{r.steps.map((s) => <li key={s.index}>{s.ok ? "✓" : "✗"} {s.type}{s.detail ? ` — ${s.detail}` : ""}</li>)}</ol>
            {r.artifact && <Chip onClick={() => void showArtifact(r.id)}>{tDevices("devices.screenshot")}</Chip>}
            {artifact?.runId === r.id && <img class="file-media" src={artifact.url} alt={`Screenshot von ${r.name}`} />}
          </li>
        ))}
        {runs.length === 0 && <li class="dim">{tDevices("devices.no_runs")}</li>}
      </ul>
    </div>
  );
}
