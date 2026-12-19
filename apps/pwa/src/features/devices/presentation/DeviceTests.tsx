import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { useDevicesFrame } from "../application/frame-context.ts";
import { EXAMPLE_TEST, TEST_STATE_LABEL, parseTestCase } from "../domain/device-model.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { tDevices } from "../i18n.ts";

export function Tests({ serial, online }: { serial: string; online: boolean }) {
  const devicesFrame = useDevicesFrame();
  const [runs, setRuns] = useState<{ id: string; name: string; state: keyof typeof TEST_STATE_LABEL; steps: { index: number; type: string; ok: boolean; detail: string | null }[]; artifact: { name: string } | null; note: string | null; env: Record<string, unknown> }[]>([]);
  const [text, setText] = useState(EXAMPLE_TEST.replace('"emulator-5554"', JSON.stringify(serial)));
  const [error, setError] = useState("");
  const [artifact, setArtifact] = useState<{ runId: string; url: string } | null>(null);
  const load = () => devicesFrame.api.deviceTests(serial).then((r) => setRuns(r.runs)).catch(() => undefined);
  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (navigator.onLine) void load(); }, 2000);
    return () => clearInterval(timer);
  }, [serial]);
  useEffect(() => () => { if (artifact) URL.revokeObjectURL(artifact.url); }, [artifact]);

  const start = async () => {
    const parsed = parseTestCase(text);
    if (!parsed.ok) return setError(parsed.error);
    setError("");
    try { await devicesFrame.api.deviceRunTest(parsed.test); void load(); } catch (err) { setError(err instanceof Error ? err.message : "Start fehlgeschlagen"); }
  };
  return (
    <div  data-testid="device-tests">
      <div class="dim file-note">{tDevices("devices.registered_steps")}</div>
      <textarea class="browser-test-editor mono" aria-label={tDevices("devices.device_test_json")} rows={10} spellcheck={false} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      {error && <div class="files-error" role="alert">{error}</div>}
      <Button disabled={!online} data-testid="device-test-start" onClick={start}>{tDevices("devices.start_test")}</Button>
      <ul class="browser-runs">
        {runs.map((r) => (
          <li key={r.id} data-testid="device-run" data-state={r.state}>
            <strong>{r.name}</strong> · <span class={`run-${r.state}`}>{TEST_STATE_LABEL[r.state]}</span>
            {r.state === "running" && <Chip onClick={() => devicesFrame.api.deviceAbortTest(serial, r.id).then(load)}>{t("common.cancel")}</Chip>}
            {r.note && <div class="dim">{r.note}</div>}
            <div class="dim">{tDevices("devices.api")} {String(r.env.apiVersion ?? "?")} · {r.env.resolution ? `${(r.env.resolution as { width: number; height: number }).width}×${(r.env.resolution as { width: number; height: number }).height}` : "?"} · {String(r.env.avdName ?? "?")}</div>
            <ol class="dim">{r.steps.map((s) => <li key={s.index}>{s.ok ? "✓" : "✗"} {s.type}{s.detail ? ` — ${s.detail}` : ""}</li>)}</ol>
            {r.artifact && <Chip onClick={async () => setArtifact({ runId: r.id, url: await devicesFrame.api.artifactUrl(`/api/devices/tests/${r.id}/artifact?serial=${encodeURIComponent(serial)}`) })}>{tDevices("devices.screenshot")}</Chip>}
            {artifact?.runId === r.id && <img class="file-media" src={artifact.url} alt={`Screenshot von ${r.name}`} />}
          </li>
        ))}
        {runs.length === 0 && <li class="dim">{tDevices("devices.no_runs")}</li>}
      </ul>
    </div>
  );
}
