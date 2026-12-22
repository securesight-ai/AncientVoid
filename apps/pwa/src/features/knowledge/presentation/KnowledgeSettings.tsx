import type { KnowledgeAuthKind, KnowledgeSourceView } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useKnowledgeFrame } from "../application/frame-context.ts";
import { useKnowledgeSettings } from "../application/use-knowledge-settings.ts";
import { statusText } from "../domain/status-text.ts";
import { SettingsSection } from "./settings-ui.tsx";
import { tKnowledge } from "../i18n.ts";

/**
 * EPIC-P74 T74.6a (ADR-0096): Wissensquellen anbinden — z. B. die
 * Librarian-Fassade auf dem HiveMind-Server, aber jeder MCP-Knowledge-Server
 * nach EPIC-P74 §3.3.1 geht. Das Geheimnis ist write-only; der Status jeder
 * Quelle steht sichtbar daneben (Fail loud). Treffer und Dokumente sind
 * fremder Text: hier nur angezeigt, nie als Anweisung weitergegeben (PRD §8.5).
 */

export function KnowledgeSettings() {
  const knowledgeFrame = useKnowledgeFrame();
  const { sources, message, busy, edit, label, setLabel, url, setUrl, authKind, setAuthKind, header, setHeader, secret, setSecret, dropSecret, setDropSecret, resetForm, startEdit, save, probe, remove } = useKnowledgeSettings();

  return (
    <SettingsSection title={tKnowledge("knowledge.knowledge_sources")} testid="knowledge-settings">
      <div class="dim settings-intro">{tKnowledge("knowledge.mcp_attach")}</div>

      <div class="connection-group" role="group" aria-label={tKnowledge("knowledge.attached_sources")}>
        {(sources ?? []).map((s) => {
          const st = statusText(s.status);
          return (
            <div key={s.id} class="connection-entry" data-testid="knowledge-source">
              <div class="connection-entry-head">
                <span class="connection-name">{s.label}</span>
                <span class={`connection-status knowledge-status ${st.ok === null ? "dim" : st.ok ? "ok" : "err"}`} data-testid="knowledge-status">
                  {st.text}
                </span>
              </div>
              <div class="mono dim connection-url">{s.url}</div>
              <div class="dim connection-models">
                {tKnowledge("knowledge.auth")} {s.auth.kind === "header" ? `Header ${s.auth.header}` : s.auth.kind === "bearer" ? "Bearer" : "keine"}
                {s.hasSecret ? " · Geheimnis hinterlegt ✓" : ""}
              </div>
              <div class="row connection-actions">
                <Button disabled={busy} onClick={() => void probe(s)}>
                  {tKnowledge("knowledge.check")}
                </Button>
                <Button disabled={busy} onClick={() => startEdit(s)}>
                  {tKnowledge("knowledge.edit")}
                </Button>
                <Button disabled={busy} aria-label={`${s.label} löschen`} variant="danger" onClick={() => void remove(s)}>
                  {t("common.delete")}
                </Button>
              </div>
            </div>
          );
        })}
        {sources !== null && sources.length === 0 && <div class="dim">{tKnowledge("knowledge.no_source")}</div>}

        <label>
          {t("composer.name")}
          <input value={label} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} placeholder={tKnowledge("knowledge.librarian")} data-testid="knowledge-label" />
        </label>
        <label>
          {tKnowledge("knowledge.mcp_address")}
          <input value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} placeholder={tKnowledge("knowledge.mcp_placeholder")} inputMode="url" autocapitalize="off" spellcheck={false} data-testid="knowledge-url" />
        </label>
        <label>
          {tKnowledge("knowledge.signin")}
          <select value={authKind} onChange={(e) => setAuthKind((e.target as HTMLSelectElement).value as KnowledgeAuthKind)} data-testid="knowledge-auth">
            <option value="bearer">{tKnowledge("knowledge.bearer_token")}</option>
            <option value="header">{tKnowledge("knowledge.own_header")}</option>
            <option value="none">{tKnowledge("knowledge.none")}</option>
          </select>
        </label>
        {authKind === "header" && (
          <label>
            {tKnowledge("knowledge.header_name")}
            <input value={header} onInput={(e) => setHeader((e.target as HTMLInputElement).value)} placeholder={tKnowledge("knowledge.x_api_key")} autocapitalize="off" spellcheck={false} />
          </label>
        )}
        {authKind !== "none" && (
          <label>
            {tKnowledge("knowledge.token")} {edit ? "(leer lassen = unverändert)" : ""}
            <input type="password" value={secret} onInput={(e) => setSecret((e.target as HTMLInputElement).value)} placeholder={edit?.hasSecret ? "neues Token eingeben, um es zu ersetzen" : ""} autocomplete="off" data-testid="knowledge-secret" />
          </label>
        )}
        {edit?.hasSecret && authKind !== "none" && (
          <label class="row" style="gap: 8px">
            <input type="checkbox" checked={dropSecret} onChange={(e) => setDropSecret((e.target as HTMLInputElement).checked)} />
            {tKnowledge("knowledge.remove_token")}
          </label>
        )}
        <div class="row" style="gap: 8px">
          <Button disabled={busy || !label.trim() || !url.trim() || (authKind === "header" && !header.trim())} onClick={() => void save()} variant="primary" data-testid="knowledge-save">
            {edit ? "Ändern" : "Quelle anbinden"}
          </Button>
          {edit && <Button onClick={resetForm}>{t("common.cancel")}</Button>}
        </div>
        <div class="dim settings-intro">{tKnowledge("knowledge.token_stays")}</div>
      </div>

      {(sources ?? []).length > 0 && (
        <div class="row" style="gap: 8px">
          <Button onClick={() => (location.hash = knowledgeFrame.shell.vaultKnowledgeHash())} variant="primary">
            {tKnowledge("knowledge.use_in_notes")}
          </Button>
        </div>
      )}

      {message && <div class={message.ok ? "fleet-message ok" : "fleet-message reply-error"}>{message.text}</div>}
    </SettingsSection>
  );
}
