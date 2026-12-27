import { t } from "../../../shared/i18n/index.ts";
import { useEffect } from "preact/hooks";
import type { WorkspacePreview } from "../application/ports.ts";
import { useWorkspacePreview } from "../application/use-workspace-preview.ts";
import { tNewSession } from "../i18n.ts";

export type WorkplaceMode = "worktree" | "direct";
export type WorktreeBase = "origin-main" | "local-head";

interface Api {
  workspacePreview: (project: string) => Promise<WorkspacePreview>;
}

/**
 * EPIC-P38 T38.4 (ADR-0057): Arbeitsort beim Start — zwei beschriftete Karten,
 * Standard „Eigener Worktree“. Die Harness-Sandbox/der Modus ist davon
 * getrennt (eigenes Feld darunter) und wird hier ausdrücklich nicht versprochen.
 */
export function WorkplaceChoice({
  hub,
  project,
  mode,
  onMode,
  confirmDirty,
  onConfirmDirty,
  confirmShared,
  onConfirmShared,
  onBlockedChange,
  base,
  onBase,
}: {
  hub: Api;
  project: string;
  mode: WorkplaceMode;
  onMode: (mode: WorkplaceMode) => void;
  base: WorktreeBase;
  onBase: (base: WorktreeBase) => void;
  confirmDirty: boolean;
  onConfirmDirty: (value: boolean) => void;
  /** ADR-0081: ausdrücklich bestätigtes parallels Schreiben in einem Nicht-Git-Ordner. */
  confirmShared: boolean;
  onConfirmShared: (value: boolean) => void;
  /** Start ist blockiert (Checkout belegt, Dirty unbestätigt, Vorschau fehlt) — Grund steht in der Karte. */
  onBlockedChange: (blocked: boolean) => void;
}) {
  const { preview, failure } = useWorkspacePreview(hub, project, () => onMode("direct"));

  const direct = mode === "direct";
  const dirty = preview?.dirty ?? [];
  // ADR-0081: „belegt“ heißt nicht mehr nur Allein-Schreiber — in Ordnern ohne Git
  // sind Mit-Nutzer erlaubt, aber nur nach Bestätigung. Git bleibt gesperrt.
  const isGitCheckout = preview ? preview.isGit : true;
  const holders = direct ? preview?.holders ?? (preview?.heldBy ? [preview.heldBy] : []) : [];
  const held = direct && preview?.heldBy ? preview.heldBy : null;
  const sharedAllowed = holders.length > 0 && !isGitCheckout && confirmShared;
  const dirtyBlock = direct && dirty.length > 0 && !confirmDirty;
  const blocked = direct && ((holders.length > 0 && !sharedAllowed) || dirtyBlock);
  useEffect(() => onBlockedChange(blocked), [blocked]);

  return (
    <fieldset class="workplace-choice" data-preview={preview ? "done" : failure ? "failed" : "pending"}>
      <legend>{t("newsession.workplace")}</legend>
      <div class="workplace-cards" role="radiogroup" aria-label={t("newsession.workplace")}>
        <label class={mode === "worktree" ? "workplace-card active" : "workplace-card"}>
          <input
            type="radio"
            name="workplace"
            value="worktree"
            aria-label={tNewSession("newsession.workplace_worktree")}
            checked={mode === "worktree"}
            disabled={preview !== null && !preview.worktreePossible}
            onChange={() => onMode("worktree")}
          />
          <strong>{tNewSession("newsession.own_worktree")}</strong>
          <span class="dim">{tNewSession("new-session.changes_in_git_copy")}</span>
          {preview !== null && !preview.worktreePossible && <span class="dim">{tNewSession("newsession.not_possible_no_git")}</span>}
        </label>
        <label class={mode === "direct" ? "workplace-card active" : "workplace-card"}>
          <input type="radio" name="workplace" value="direct" aria-label={tNewSession("newsession.workplace_direct")} checked={mode === "direct"} onChange={() => onMode("direct")} />
          <strong>{t("newsession.project_direct")}</strong>
          <span class="dim">{tNewSession("newsession.agent_works_in_project")}</span>
        </label>
      </div>
      {!direct && preview?.mainBranch && (
        <label class="workplace-base">
          {tNewSession("newsession.worktree_base")}
          <select value={base} onChange={(e) => onBase((e.target as HTMLSelectElement).value as WorktreeBase)}>
            <option value="origin-main">{tNewSession("newsession.worktree_base_origin", { "branch": preview.mainBranch })}</option>
            <option value="local-head">{tNewSession("newsession.worktree_base_local")}</option>
          </select>
        </label>
      )}
      <p class="dim workplace-note">
        {tNewSession("newsession.worktree_separates_files_only")}
      </p>
      {failure && <div class="workplace-warn" role="status">{failure}</div>}
      {direct && preview && (
        <div class="workplace-detail" data-testid="workplace-detail">
          <div class="mono">{preview.checkoutId}</div>
          {preview.branch && <div class="dim">{t("common.branch")} {preview.branch}</div>}
          <div class="dim">{tNewSession("new-session.other_program_changes")}</div>
          {held && isGitCheckout && <div class="workplace-warn" role="alert">{tNewSession("newsession.other_session_writes")}{held.slice(0, 8)}{tNewSession("newsession.stop_or_choose")}</div>}
          {holders.length > 0 && !isGitCheckout && (
            <div class="workplace-warn" role="alert">
              <div>
                {tNewSession("newsession.in_this_folder")} {holders.length === 1
                  ? tNewSession("new-session.writers_singular", { "list": holders.map((h) => h.slice(0, 8)).join(", ") })
                  : tNewSession("new-session.writers_plural", { "n": holders.length, "list": holders.map((h) => h.slice(0, 8)).join(", ") })}
                {tNewSession("newsession.no_git_no_separation")}
              </div>
              <label class="workplace-confirm">
                <input type="checkbox" checked={confirmShared} onChange={(e) => onConfirmShared((e.target as HTMLInputElement).checked)} />
                {tNewSession("newsession.multiple_sessions_accept")}
              </label>
            </div>
          )}
          {dirty.length > 0 && (
            <div class="workplace-warn" role="alert">
              <div>{tNewSession("newsession.unsaved_changes_in_project")}{dirty.length}{preview.dirtyTruncated ? "+" : ""}):</div>
              <ul class="mono">
                {dirty.slice(0, 8).map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              <label class="workplace-confirm">
                <input type="checkbox" checked={confirmDirty} onChange={(e) => onConfirmDirty((e.target as HTMLInputElement).checked)} />
                {tNewSession("newsession.start_anyway_untouched")}
              </label>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
