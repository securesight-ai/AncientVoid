import type { DeviceSetupStatus } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";

/** In-App-Setup (2026-11-24): SDK installieren, solange die Fähigkeit fehlt. */
export function DeviceSetup({ setup, online, sdkRoot, onSdkRoot, onStart }: { setup: DeviceSetupStatus; online: boolean; sdkRoot: string; onSdkRoot: (value: string) => void; onStart: () => void }) {
  return (
    <div class="device-setup" data-testid="device-setup">
      <strong>{t("devices.setup_title")}</strong>
      <div class="dim">{t("devices.setup_hint")}</div>
      <form
        class="browser-url"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <input
          aria-label={t("devices.setup_target")}
          placeholder={t("devices.setup_target")}
          value={sdkRoot}
          disabled={!online || setup.state === "running"}
          maxLength={4096}
          data-testid="device-setup-target"
          onInput={(e) => onSdkRoot((e.target as HTMLInputElement).value)}
        />
        <Button type="submit" disabled={!online || !sdkRoot.trim() || setup.state === "running"} data-testid="device-setup-start">
          {t("devices.setup_start")}
        </Button>
      </form>
      <div data-testid="device-setup-state">
        {setup.state === "running" && <span class="dim">{t("devices.setup_running")} — {t(`devices.setup_phase_${setup.phase}`)}</span>}
        {setup.state === "done" && <span class="run-ready">{t("devices.setup_done")}</span>}
        {setup.state === "failed" && <span class="files-error" role="alert">{t("devices.setup_failed")}: {setup.reason ?? "?"}</span>}
      </div>
      {setup.tail && <details><summary class="dim">{t("devices.setup_log")}</summary><pre class="file-text mono">{setup.tail}</pre></details>}
    </div>
  );
}
