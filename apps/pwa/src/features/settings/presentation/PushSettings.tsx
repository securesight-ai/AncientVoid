import { t } from "../../../shared/i18n/index.ts";
import { SettingRow, SettingsSection, Switch } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { usePushSettings } from "../application/use-push-settings.ts";


const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutes = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "");

/**
 * T8.3 (ADR-0026): push notifications — off until you turn them on; the
 * inbox (bell) stays the complete list. Delivery status per device visible.
 */
export function PushSettings() {
  const { state, error, info, prefs, support, run, mine, save, setEnabled, sendTest, subscribe, unsubscribe } = usePushSettings();

  return (
    <SettingsSection title={t("notifications.title")} testid="push-settings">
      <p class="dim settings-intro">
        {tSettings("settings.push_note")}
      </p>
      {error && <div class="reply-error">{error}</div>}
      {info && <div class="dim">{info}</div>}
      {state && (
        <SettingRow label={tSettings("settings.push_on_hub")} hint="aus, bis du es einschaltest">
          <Switch label={tSettings("settings.allow_push")} checked={state.enabled} onChange={(next) => void run(() => setEnabled(next))} />
        </SettingRow>
      )}
      {state?.enabled && (
        <>
          {support === "unsupported" && <div class="push-status warn">{tSettings("settings.no_push_browser")}</div>}
          {support === "denied" && <div class="push-status err">{tSettings("settings.notifications_blocked")}</div>}
          {support === "ok" && (
            <div class="row" style="gap: 8px; flex-wrap: wrap; justify-content: flex-start">
              {mine.length === 0 ? (
                <Button onClick={() => void run(() => subscribe(state.publicKey!), "Dieses Gerät bekommt jetzt Push.")} variant="primary">
                  {tSettings("settings.turn_on_device")}
                </Button>
              ) : (
                <>
                  <Button onClick={() => void run(sendTest, "Test gesendet — kommt er an?")}>
                    {tSettings("settings.send_test")}
                  </Button>
                  <Button onClick={() => void run(() => unsubscribe(), "Push auf diesem Gerät aus.")}>
                    {tSettings("settings.off_on_device")}
                  </Button>
                </>
              )}
            </div>
          )}
          <SettingRow label={tSettings("settings.also_completed_turn")} hint="sonst nur Freigaben und Fehler">
            <Switch label={tSettings("settings.also_when_done")} checked={prefs.done} onChange={(next) => save({ ...prefs, done: next })} />
          </SettingRow>
          <SettingRow label={tSettings("settings.quiet_time")}>
            <span class="quiet-control">
              <Switch label={tSettings("settings.quiet_time")} checked={prefs.quiet !== null} onChange={(next) => save({ ...prefs, quiet: next ? { from: 22 * 60, to: 7 * 60 } : null })} />
              {prefs.quiet && (
              <>
                <input type="time" aria-label={tSettings("settings.quiet_from")} value={hhmm(prefs.quiet.from)} onInput={(e) => save({ ...prefs, quiet: { ...prefs.quiet!, from: minutes((e.target as HTMLInputElement).value) } })} />
                {tSettings("settings.until")}
                <input type="time" aria-label={tSettings("settings.quiet_until")} value={hhmm(prefs.quiet.to)} onInput={(e) => save({ ...prefs, quiet: { ...prefs.quiet!, to: minutes((e.target as HTMLInputElement).value) } })} />
              </>
              )}
            </span>
          </SettingRow>
          {mine.length > 0 && support === "ok" && (
            <Button onClick={() => void run(() => subscribe(state.publicKey!), "Einstellungen übernommen.")}>
              {tSettings("settings.apply_for_device")}
            </Button>
          )}
          {state.subscriptions.length > 0 && (
            <div class="push-devices">
              {state.subscriptions.map((s) => (
                <div key={s.id} class={`push-device ${s.gone ? "gone" : s.lastError ? "failed" : ""}`}>
                  <strong>{s.device ?? "Gerät"}</strong>
                  {s.mine ? " (dieses)" : ""} · {s.service}
                  <div class="dim">
                    {s.gone
                      ? s.lastError
                      : s.lastError
                        ? `Zustellung fehlgeschlagen ${when(s.lastErrorAt)}: ${s.lastError}`
                        : s.lastOkAt
                          ? `zuletzt zugestellt ${when(s.lastOkAt)}`
                          : "noch nichts gesendet"}
                    {s.quiet ? ` · Ruhe ${hhmm(s.quiet.from)}–${hhmm(s.quiet.to)}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </SettingsSection>
  );
}
