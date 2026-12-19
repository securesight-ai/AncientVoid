import { useEffect, useState } from "preact/hooks";
import { useDevicesFrame } from "../application/frame-context.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tDevices } from "../i18n.ts";

export function Logs({ serial, online }: { serial: string; online: boolean }) {
  const devicesFrame = useDevicesFrame();
  const [text, setText] = useState("");
  const [meta, setMeta] = useState<{ truncated: boolean; at: string } | null>(null);
  const [auto, setAuto] = useState(false);
  const [error, setError] = useState("");
  const load = () => devicesFrame.api.deviceLogs(serial).then((r) => { setText(r.text); setMeta({ truncated: r.truncated, at: r.at }); }).catch((e) => setError(e instanceof Error ? e.message : "Logs nicht lesbar"));
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (navigator.onLine && document.visibilityState === "visible") void load(); }, 10_000);
    return () => clearInterval(t);
  }, [auto, serial]);
  return (
    <div class="device-logs" data-testid="device-logs">
      <div class="file-tools">
        <Button disabled={!online} onClick={() => void load()}>{tDevices("devices.load_logcat")}</Button>
        <label class="dim"><input type="checkbox" checked={auto} onChange={(e) => setAuto((e.target as HTMLInputElement).checked)} /> {tDevices("devices.every_10s")}</label>
        {meta && <span class="dim">{meta.at}{meta.truncated ? " · gekürzt" : ""}</span>}
      </div>
      {error && <div class="files-error" role="alert">{error}</div>}
      <pre class="file-text mono">{text || "Noch nicht geladen."}</pre>
    </div>
  );
}

export function Tree({ serial, online }: { serial: string; online: boolean }) {
  const devicesFrame = useDevicesFrame();
  const [xml, setXml] = useState("");
  const [error, setError] = useState("");
  const [at, setAt] = useState("");
  return (
    <div class="device-tree" data-testid="device-tree">
      <div class="file-tools">
        <Button
          disabled={!online}
          onClick={() => devicesFrame.api.deviceTree(serial).then((t) => { setXml(t); setAt(new Date().toISOString()); setError(""); }).catch((e) => setError(e instanceof Error ? e.message : "Baum nicht lesbar"))}
        >
          {tDevices("devices.load_a11y")}
        </Button>
        {at && <span class="dim">{at}</span>}
      </div>
      {error && <div class="files-error" role="alert">{error}</div>}
      <pre class="file-text mono">{xml || "Noch nicht geladen."}</pre>
    </div>
  );
}
