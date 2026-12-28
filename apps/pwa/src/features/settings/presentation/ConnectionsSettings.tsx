import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { EndpointEntryView, EndpointKind, VoidWardenConnectionView } from "@ancientvoid/contracts";
import { ago } from "../domain/ago.ts";
import { endpointStatusText, vwStatusText } from "../domain/connection-status.ts";
import { KIND_LABEL } from "../application/endpoint-labels.ts";
import { ReportSettings } from "./ReportSettings.tsx";
import { ForgeGithubGroup } from "./ForgeGithubGroup.tsx";
import { SettingsSection } from "./parts.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { tSettings } from "../i18n.ts";
import { useConnections } from "../application/use-connections.ts";


/**
 * Verbindungs-Registry (Optionen): VoidWarden-Instanzen und Modell-/Tool-
 * Endpoints. VoidWarden bekommt pro Eintrag ein eigenes read-only-Token,
 * einmalig sichtbar — der Status ist die letzte Meldung dieses Tokens am Hub.
 * Endpoint-Schlüssel sind write-only: der Hub speichert nur den Hash und sagt
 * nur, ob einer gesetzt ist. Der Prüf-Knopf fragt Erreichbarkeit ohne Schlüssel
 * ab (jede HTTP-Antwort zählt, auch 401/403).
 */

export function ConnectionsSettings() {
  const conn = useConnections();
  const { voidwarden, endpoints, forgeGithub, message, busy, issued, clearIssued } = conn;

  // VoidWarden-Formular
  const [vwEdit, setVwEdit] = useState<VoidWardenConnectionView | null>(null);
  const [vwName, setVwName] = useState("");
  const [vwEndpoint, setVwEndpoint] = useState("");
  const [vwRotate, setVwRotate] = useState(false);

  // Endpoint-Formular
  const [epEdit, setEpEdit] = useState<EndpointEntryView | null>(null);
  const [epName, setEpName] = useState("");
  const [epKind, setEpKind] = useState<EndpointKind>("llm");
  const [epUrl, setEpUrl] = useState("");
  const [epKey, setEpKey] = useState("");
  const [epDropKey, setEpDropKey] = useState(false);
  const [epModels, setEpModels] = useState("");

  const resetVw = () => (setVwEdit(null), setVwName(""), setVwEndpoint(""), setVwRotate(false));
  const resetEp = () => (setEpEdit(null), setEpName(""), setEpKind("llm"), setEpUrl(""), setEpKey(""), setEpDropKey(false), setEpModels(""));

  const saveVoidWarden = () =>
    conn.saveVoidWarden(
      vwEdit,
      { name: vwName.trim(), ...(vwEndpoint.trim() ? { endpoint: vwEndpoint.trim() } : {}), ...(vwEdit && vwRotate ? { rotate: true } : {}) },
      resetVw,
    );

  const editVoidWarden = (c: VoidWardenConnectionView) => {
    clearIssued();
    setVwEdit(c);
    setVwName(c.name);
    setVwEndpoint(c.endpoint ?? "");
    setVwRotate(false);
  };

  const saveEndpoint = () => {
    const models = epModels.split(",").map((m) => m.trim()).filter((m) => m.length > 0);
    const key: { apiKey?: string | null } = epDropKey ? { apiKey: null } : epKey.trim() ? { apiKey: epKey.trim() } : {};
    return conn.saveEndpoint(epEdit, { name: epName.trim(), kind: epKind, baseUrl: epUrl.trim(), models, ...key }, resetEp);
  };

  const editEndpoint = (e: EndpointEntryView) => {
    clearIssued();
    setEpEdit(e);
    setEpName(e.name);
    setEpKind(e.kind);
    setEpUrl(e.baseUrl);
    setEpKey("");
    setEpDropKey(false);
    setEpModels(e.models.join(", "));
  };

  return (
    <SettingsSection title={tSettings("settings.connections")} testid="connections-settings">
      <div class="dim settings-intro">{tSettings("settings.voidwarden_note")}</div>

      <div class="connection-group" role="group" aria-label={tSettings("settings.voidwarden")}>
        <strong class="connection-group-title">{tSettings("settings.voidwarden")}</strong>
        {(voidwarden ?? []).map((c) => {
          const st = vwStatusText(c.lastSeenAt, ago);
          return (
            <div key={c.id} class="connection-entry">
              <div class="connection-entry-head">
                <span class="connection-name">{c.name}</span>
                <span class={st.ok ? "connection-status ok" : "connection-status dim"}>{st.text}</span>
              </div>
              {c.endpoint && <div class="mono dim connection-url">{c.endpoint}</div>}
              <div class="row connection-actions">
                <Button disabled={busy} onClick={() => editVoidWarden(c)}>
                  {tSettings("settings.edit")}
                </Button>
                <Button disabled={busy} aria-label={`${c.name} löschen`} onClick={() => void conn.removeVoidWarden(c.id)} variant="danger">
                  {t("common.delete")}
                </Button>
              </div>
            </div>
          );
        })}
        {voidwarden !== null && voidwarden.length === 0 && <div class="dim">{tSettings("settings.no_instance")}</div>}

        <label>
          {t("composer.name")}
          <input value={vwName} onInput={(e) => setVwName((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.nyx_board")} />
        </label>
        <label>
          {tSettings("settings.endpoint_optional")}
          <input value={vwEndpoint} onInput={(e) => setVwEndpoint((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.pixel_url")} inputMode="url" autocapitalize="off" spellcheck={false} />
        </label>
        {vwEdit && (
          <label class="row" style="gap: 8px">
            <input type="checkbox" checked={vwRotate} onChange={(e) => setVwRotate((e.target as HTMLInputElement).checked)} />
            {tSettings("settings.replace_token")}
          </label>
        )}
        <div class="row" style="gap: 8px">
          <Button disabled={busy || !vwName.trim()} onClick={() => void saveVoidWarden()} variant="primary">
            {vwEdit ? "Ändern" : "Verbindung anlegen"}
          </Button>
          {vwEdit && (
            <Button onClick={resetVw}>
              {t("common.cancel")}
            </Button>
          )}
        </div>

        {issued && (
          <div class="connection-token">
            <div class="connection-token-title">{tSettings("settings.token_for")}{issued.name}{tSettings("settings.once_shown")}</div>
            <div class="mono connection-token-value">{issued.token}</div>
            <div class="dim">{tSettings("settings.copy_to_voidwarden")}</div>
            <Button onClick={() => conn.copyToken(issued.token)}>
              {t("session.copy")}
            </Button>
          </div>
        )}
      </div>

      <div class="connection-group" role="group" aria-label={tSettings("settings.model_tool_endpoints")}>
        <strong class="connection-group-title">{tSettings("settings.model_tool")}</strong>
        {(endpoints ?? []).map((e) => {
          const st = endpointStatusText(e.probe, ago);
          return (
            <div key={e.id} class="connection-entry">
              <div class="connection-entry-head">
                <span class="connection-name">
                  {e.name} <span class="dim">· {KIND_LABEL[e.kind]}</span>
                </span>
                <span class={st.ok === null ? "connection-status dim" : st.ok ? "connection-status ok" : "connection-status err"}>{st.text}</span>
              </div>
              <div class="mono dim connection-url">{e.baseUrl}</div>
              <div class="dim connection-models">
                {e.models.length > 0 ? e.models.join(", ") : "keine Modelle aktiviert"}
                {e.hasKey ? " · Schlüssel hinterlegt ✓" : ""}
              </div>
              <div class="row connection-actions">
                <Button disabled={busy} onClick={() => void conn.probe(e)}>
                  {tSettings("settings.check")}
                </Button>
                <Button disabled={busy} onClick={() => editEndpoint(e)}>
                  {tSettings("settings.edit")}
                </Button>
                <Button disabled={busy} aria-label={`${e.name} löschen`} onClick={() => void conn.removeEndpoint(e.id)} variant="danger">
                  {t("common.delete")}
                </Button>
              </div>
            </div>
          );
        })}
        {endpoints !== null && endpoints.length === 0 && <div class="dim">{tSettings("settings.no_endpoint")}</div>}

        <label>
          {t("composer.name")}
          <input value={epName} onInput={(e) => setEpName((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.gpubox")} />
        </label>
        <label>
          {tSettings("settings.type")}
          <select value={epKind} onChange={(e) => setEpKind((e.target as HTMLSelectElement).value as EndpointKind)}>
            <option value="llm">{tSettings("settings.llm")}</option>
            <option value="image">{tSettings("settings.image_recognition")}</option>
            <option value="video">{tSettings("settings.video_recognition")}</option>
            <option value="other">{t("notifications.section_rest")}</option>
          </select>
        </label>
        <label>
          {tSettings("settings.endpoint_url2")}
          <input value={epUrl} onInput={(e) => setEpUrl((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.endpoint_url")} inputMode="url" autocapitalize="off" spellcheck={false} />
        </label>
        <label>
          {tSettings("settings.api_key")} {epEdit ? "(leer lassen = unverändert)" : "(optional)"}
          <input type="password" value={epKey} onInput={(e) => setEpKey((e.target as HTMLInputElement).value)} placeholder={epEdit?.hasKey ? "neuen Key eingeben, um ihn zu ersetzen" : "sk-…"} autocomplete="off" />
        </label>
        {epEdit?.hasKey && (
          <label class="row" style="gap: 8px">
            <input type="checkbox" checked={epDropKey} onChange={(e) => setEpDropKey((e.target as HTMLInputElement).checked)} />
            {tSettings("settings.remove_key")}
          </label>
        )}
        <label>
          {tSettings("settings.enabled_models")}
          <input value={epModels} onInput={(e) => setEpModels((e.target as HTMLInputElement).value)} placeholder={tSettings("settings.halogen_models")} autocapitalize="off" autocorrect="off" spellcheck={false} />
        </label>
        <div class="row" style="gap: 8px">
          <Button disabled={busy || !epName.trim() || !epUrl.trim()} onClick={() => void saveEndpoint()} variant="primary">
            {epEdit ? "Ändern" : "Endpoint anlegen"}
          </Button>
          {epEdit && (
            <Button onClick={resetEp}>
              {t("common.cancel")}
            </Button>
          )}
        </div>
        <div class="dim settings-intro">{tSettings("settings.key_hash")}</div>
      </div>

      <ReportSettings />
      <ForgeGithubGroup forgeGithub={forgeGithub} busy={busy} onSave={conn.saveGitHubToken} />

      {message && <div class={message.ok ? "fleet-message ok" : "fleet-message reply-error"}>{message.text}</div>}
    </SettingsSection>
  );
}
