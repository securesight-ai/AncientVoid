import type { DeviceSetupStatus } from "@ancientvoid/contracts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { tDevices, tDevicesDynamic } from "../i18n.ts";

/** In-App-Setup (2026-11-24): SDK installieren, solange die Fähigkeit fehlt. */
export function DeviceSetup({ setup, online, sdkRoot, onSdkRoot, onStart }: { setup: DeviceSetupStatus; online: boolean; sdkRoot: string; onSdkRoot: (value: string) => void; onStart: () => void }) {
  return (
    <div class="device-setup" data-testid="device-setup">
      <strong>{tDevices("devices.setup_title")}</strong>
      <div class="dim">{tDevices("devices.setup_hint")}</div>
      <form
        class="browser-url"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <input
          aria-label={tDevices("devices.setup_target")}
          placeholder={tDevices("devices.setup_target")}
          value={sdkRoot}
          disabled={!online || setup.state === "running"}
          maxLength={4096}
          data-testid="device-setup-target"
          onInput={(e) => onSdkRoot((e.target as HTMLInputElement).value)}
        />
        <Button type="submit" disabled={!online || !sdkRoot.trim() || setup.state === "running"} data-testid="device-setup-start">
          {tDevices("devices.setup_start")}
        </Button>
      </form>
      <div data-testid="device-setup-state">
        {setup.state === "running" && <span class="dim">{tDevices("devices.setup_running")} — {tDevicesDynamic(`devices.setup_phase_${setup.phase}`)}</span>}
        {setup.state === "done" && <span class="run-ready">{tDevices("devices.setup_done")}</span>}
        {setup.state === "failed" && <span class="files-error" role="alert">{tDevices("devices.setup_failed")}: {setup.reason ?? "?"}</span>}
      </div>
      {setup.tail && <details><summary class="dim">{tDevices("devices.setup_log")}</summary><pre class="file-text mono">{setup.tail}</pre></details>}
    </div>
  );
}
