import { useDeviceLogs, useDeviceTree } from "../application/use-device-inspect.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tDevices } from "../i18n.ts";

export function Logs({ serial, online }: { serial: string; online: boolean }) {
  const { text, meta, auto, setAuto, error, load } = useDeviceLogs(serial);
  return (
    <div class="device-logs" data-testid="device-logs">
      <div class="file-tools">
        <Button disabled={!online} onClick={load}>{tDevices("devices.load_logcat")}</Button>
        <label class="dim"><input type="checkbox" checked={auto} onChange={(e) => setAuto((e.target as HTMLInputElement).checked)} /> {tDevices("devices.every_10s")}</label>
        {meta && <span class="dim">{meta.at}{meta.truncated ? " · gekürzt" : ""}</span>}
      </div>
      {error && <div class="files-error" role="alert">{error}</div>}
      <pre class="file-text mono">{text || "Noch nicht geladen."}</pre>
    </div>
  );
}

export function Tree({ serial, online }: { serial: string; online: boolean }) {
  const { xml, at, error, load } = useDeviceTree(serial);
  return (
    <div class="device-tree" data-testid="device-tree">
      <div class="file-tools">
        <Button
          disabled={!online}
          onClick={load}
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
