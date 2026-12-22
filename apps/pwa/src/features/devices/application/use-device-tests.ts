import { useEffect, useState } from "preact/hooks";
import { useDevicesFrame } from "./frame-context.ts";
import { parseTestCase } from "../domain/device-model.ts";
import type { DevicesClient } from "./ports.ts";

export type DeviceRun = Awaited<ReturnType<DevicesClient["deviceTests"]>>["runs"][number];

/** Testläufe eines Geräts: alle 2 s lesen (online), starten, abbrechen, Screenshot als Objekt-URL halten und freigeben. */
export function useDeviceTests(serial: string) {
  const { api } = useDevicesFrame();
  const [runs, setRuns] = useState<DeviceRun[]>([]);
  const [error, setError] = useState("");
  const [artifact, setArtifact] = useState<{ runId: string; url: string } | null>(null);
  const load = () => api.deviceTests(serial).then((r) => setRuns(r.runs)).catch(() => undefined);
  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (navigator.onLine) void load(); }, 2000);
    return () => clearInterval(timer);
  }, [serial]);
  useEffect(() => () => { if (artifact) URL.revokeObjectURL(artifact.url); }, [artifact]);

  const start = async (text: string) => {
    const parsed = parseTestCase(text);
    if (!parsed.ok) return setError(parsed.error);
    setError("");
    try { await api.deviceRunTest(parsed.test); void load(); } catch (err) { setError(err instanceof Error ? err.message : "Start fehlgeschlagen"); }
  };
  const abort = (runId: string) => void api.deviceAbortTest(serial, runId).then(load);
  const showArtifact = async (runId: string) => setArtifact({ runId, url: await api.artifactUrl(`/api/devices/tests/${runId}/artifact?serial=${encodeURIComponent(serial)}`) });
  return { runs, error, artifact, start, abort, showArtifact };
}
