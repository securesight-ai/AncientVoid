import { useState } from "preact/hooks";
import { useTeamPairing } from "../application/use-team-pairing.ts";
import { SettingRow, SettingsSection } from "./settings-ui.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tTeam } from "../i18n.ts";

/**
 * EPIC-P83 T83.3 (V6, ADR-0118 §7): Team-Kopplung in den Einstellungen —
 * Einladung erzeugen / beitreten, Codes vorlesen und tippen. Passkey folgt;
 * bis dahin reicht die Bestätigung per Knopf (wie hubctl team confirm).
 */
export function TeamPairingSettings() {
  const { status, pins, busy, message, available, invite, join, confirm } = useTeamPairing();
  const [inviteIn, setInviteIn] = useState("");
  const [codeIn, setCodeIn] = useState("");

  const joinTeam = async () => {
    if (await join(inviteIn)) setInviteIn("");
  };
  const confirmCode = async () => {
    if (await confirm(codeIn)) setCodeIn("");
  };

  return (
    <SettingsSection title={tTeam("team.pairing_title")}>
      {!available && (
        <p class="dim" data-testid="team-pairing-off">
          {tTeam("team.listen_off")}
        </p>
      )}
      {available && (
        <>
          <SettingRow label={tTeam("team.state")} hint={status?.teamId || undefined}>
            <span class="mono" data-testid="team-pairing-state">
              {status?.state ?? "…"}
            </span>
          </SettingRow>
          {status?.codeA && (
            <SettingRow label={tTeam("team.read_aloud")} hint={tTeam("team.read_aloud_hint")}>
              <code class="mono" data-testid="team-pairing-code">
                {status.codeA}
              </code>
            </SettingRow>
          )}
          {status?.inviteText && (
            <SettingRow label={tTeam("team.invite_text")} hint={tTeam("team.invite_hint")}>
              <textarea class="mono" readOnly rows={3} value={status.inviteText} data-testid="team-invite-text" />
            </SettingRow>
          )}
          <div class="row" style="gap: 8px; flex-wrap: wrap">
            <Button
              disabled={busy || status?.state === "waiting" || status?.state === "joined"}
              onClick={() => void invite()}
              variant="primary"
              data-testid="team-invite-btn"
            >
              {tTeam("team.create_invite")}
            </Button>
          </div>
          <SettingRow label={tTeam("team.join_invite")}>
            <input
              value={inviteIn}
              onInput={(e) => setInviteIn(e.currentTarget.value)}
              placeholder={tTeam("team.join_placeholder")}
              data-testid="team-join-input"
            />
            <Button disabled={busy || !inviteIn.trim()} onClick={() => void joinTeam()} data-testid="team-join-btn">
              {tTeam("team.join")}
            </Button>
          </SettingRow>
          <SettingRow label={tTeam("team.type_code")} hint={tTeam("team.type_code_hint")}>
            <input
              value={codeIn}
              onInput={(e) => setCodeIn(e.currentTarget.value)}
              inputMode="numeric"
              maxLength={8}
              placeholder={tTeam("team.code_placeholder")}
              data-testid="team-code-input"
            />
            <Button
              disabled={busy || !/^\d{8}$/.test(codeIn.trim())}
              onClick={() => void confirmCode()}
              data-testid="team-confirm-btn"
            >
              {tTeam("team.confirm")}
            </Button>
          </SettingRow>
          {pins.length > 0 && (
            <div class="fleet-peers" data-testid="team-pins">
              {pins.map((p) => (
                <div key={p.instanceId} class="setting-row">
                  <span class="setting-label">
                    <strong class="mono">{p.instanceId.slice(0, 12)}…</strong>{" "}
                    <span class="dim">{p.state}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {message && (
        <div class={message.ok ? "fleet-message ok" : "fleet-message reply-error"} data-testid="team-pairing-msg">
          {message.text}
        </div>
      )}
    </SettingsSection>
  );
}
