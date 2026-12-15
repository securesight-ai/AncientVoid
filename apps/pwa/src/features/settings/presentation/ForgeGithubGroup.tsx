import { useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";

type ForgeGithub = { tokenFile: string | null; present: boolean } | null;

/** EPIC-P73 (ADR-0094): GitHub-Token-Status (write-only) und Eingabe; aus ConnectionsSettings (T112.121). */
export function ForgeGithubGroup({ forgeGithub, busy, onSave }: { forgeGithub: ForgeGithub; busy: boolean; onSave: (token: string) => Promise<boolean> }) {
  const [ghToken, setGhToken] = useState("");
  const save = async () => {
    if (await onSave(ghToken)) setGhToken("");
  };
  return (
      <div class="connection-group" role="group" aria-label={t("settings.forge_github_token")}>
        <strong class="connection-group-title">{t("settings.forge_github")}</strong>
        <div class="connection-entry">
          <div class="connection-entry-head">
            <span class="connection-name">{t("settings.issue_bridge")}</span>
            <span class={forgeGithub?.present ? "connection-status ok" : "connection-status dim"} data-testid="forge-github-status">
              {forgeGithub === null ? "nicht konfiguriert" : forgeGithub.present ? "Token hinterlegt ✓" : "kein Token"}
            </span>
          </div>
          {forgeGithub?.tokenFile && <div class="mono dim connection-url">{forgeGithub.tokenFile}</div>}
          {forgeGithub === null && <div class="dim">{t("settings.tokenfile_missing")}</div>}
        </div>
        {forgeGithub !== null && (
          <>
            <label>
              {t("settings.token_github")}
              <input type="password" value={ghToken} onInput={(e) => setGhToken((e.target as HTMLInputElement).value)} placeholder={t("settings.github_pat")} autocapitalize="off" spellcheck={false} autocomplete="off" data-testid="forge-github-token-input" />
            </label>
            <div class="row" style="gap: 8px">
              <Button disabled={busy || ghToken.trim().length < 10} onClick={() => void save()} variant="primary" data-testid="forge-github-save">
                {t("settings.save_token")}
              </Button>
            </div>
            <div class="dim settings-intro">{t("settings.write_only")}</div>
          </>
        )}
      </div>
  );
}
