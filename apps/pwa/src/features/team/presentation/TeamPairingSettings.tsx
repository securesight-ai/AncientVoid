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

  const joinTeam = () => void join(inviteIn, () => setInviteIn(""));
  const confirmCode = () => void confirm(codeIn, () => setCodeIn(""));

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
          {pins.length > 0 && <section data-testid="team-pins" class="sw-sky team-pins">
            <strong>{tTeam("team.trusted")} · {pins.length}</strong>
            <p class="dim">{tTeam("team.trust_hint")}</p>
            {pins.map(p => <details key={p.instanceId}>
              <summary>
                <span aria-hidden="true">◇ </span>
                {status?.peerInstanceId === p.instanceId && status.peerLabel || p.instanceId.slice(0, 12)}
                <small> · {p.state}</small>
              </summary>
              <code>{p.instanceId}</code>
              <p>{tTeam("team.since")} <time dateTime={p.pinnedAt}>{new Date(p.pinnedAt).toLocaleString()}</time></p>
              <code>{p.spkiSha256}</code>
            </details>)}
          </section>}
          {status?.error && <p role="alert">{status.error}</p>}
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
            <Button disabled={busy || !inviteIn.trim()} onClick={joinTeam} data-testid="team-join-btn">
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
              onClick={confirmCode}
              data-testid="team-confirm-btn"
            >
              {tTeam("team.confirm")}
            </Button>
          </SettingRow>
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
