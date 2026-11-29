import { useEffect, useState } from "preact/hooks";
import type { EntireCheckpoint, GitGraphCommit } from "@ancientvoid/contracts";
import { remoteHost, type HubApi } from "../../shared/api.ts";
import { t } from "../../shared/i18n/index.ts";
import { fmtNumber } from "../../shared/i18n/format.ts";
import { Button } from "../../shared/ui/index.ts";
import { formatAt } from "./TrailBand.tsx";
import { isQueryableCheckpoint } from "./trail-model.ts";
import { entireFailure } from "./useEntireTrails.ts";

/**
 * EPIC-P91 T91.11: Details eines Checkpoints. Agent, Modell und Token kommen von
 * Entire; die Dateien aus dem Git-Graph-Commit. Eine Zusammenfassung liefert die
 * CLI nicht (ADR-0132) — hier wird keine erfunden.
 */
export type CheckpointState =
  | { status: "loading" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; checkpoint: EntireCheckpoint };

/** Fragt nur nach, wenn die ID die vereinbarte Form hat und das Ziel auf diesem Hub liegt. */
export async function loadCheckpoint(api: Pick<HubApi, "entireCheckpoint">, target: string, id: string, remote: boolean): Promise<CheckpointState> {
  if (!isQueryableCheckpoint(id)) return { status: "unavailable", message: t("git-graph.checkpoint_unqueryable") };
  if (remote) return { status: "unavailable", message: t("git-graph.entire_remote") };
  try {
    const result = await api.entireCheckpoint(target, id);
    return result.ok ? { status: "ready", checkpoint: result } : { status: "unavailable", message: result.message };
  } catch (error) {
    return { status: "unavailable", message: entireFailure(error) };
  }
}

export function CheckpointBody({
  id,
  commit,
  state,
  onOpenFile,
  onClose,
}: {
  id: string;
  commit: GitGraphCommit;
  state: CheckpointState;
  /** null: Projekt ohne Session-Explorer — Dateien nur als Text. */
  onOpenFile: ((path: string) => void) | null;
  onClose: () => void;
}) {
  return (
    <>
      <div class="trail-sheet-head">
        <h3>{t("git-graph.checkpoint")}</h3>
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
      <p class="trail-checkpoint-id">
        <code>{id}</code>
      </p>
      <p class="trail-entry-commit">
        <code>{commit.shortSha}</code> {commit.subject}
      </p>
      {state.status === "loading" && <p class="dim">{t("git-graph.checkpoint_loading")}</p>}
      {state.status === "unavailable" && (
        <p class="trail-status" data-testid="checkpoint-unavailable" role="status">
          {state.message}
        </p>
      )}
      {state.status === "ready" && (
        <>
          {state.checkpoint.branch && (
            <p class="dim">
              {t("git-graph.checkpoint_branch")} {state.checkpoint.branch}
            </p>
          )}
          {state.checkpoint.sessions.length === 0 && <p class="dim">{t("git-graph.checkpoint_no_sessions")}</p>}
          <ul class="trail-sessions">
            {state.checkpoint.sessions.map((s, i) => (
              <li key={`${s.sessionId}${i}`} data-testid="checkpoint-session">
                <strong>{s.agent}</strong> · {s.model}
                {s.createdAt && ` · ${formatAt(s.createdAt)}`}
                {s.tokens ? (
                  <dl class="trail-tokens">
                    {(
                      [
                        [t("git-graph.tokens_input"), s.tokens.input],
                        [t("git-graph.tokens_output"), s.tokens.output],
                        [t("git-graph.tokens_cache_read"), s.tokens.cacheRead],
                        [t("git-graph.tokens_cache_write"), s.tokens.cacheCreation],
                        [t("git-graph.tokens_calls"), s.tokens.apiCalls],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt class="dim">{label}</dt>
                        <dd>{fmtNumber(value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p class="dim">{t("git-graph.tokens_none")}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 class="trail-files-title">{t("git-graph.checkpoint_files")}</h4>
      <ul class="git-graph-files" data-testid="checkpoint-files">
        {commit.files.map((f) => (
          <li key={f.path}>
            {onOpenFile ? (
              <Button variant="link" onClick={() => onOpenFile(f.path)}>
                <span class="git-graph-status">{f.status}</span> {f.path}
              </Button>
            ) : (
              <>
                <span class="git-graph-status">{f.status}</span> {f.path}
              </>
            )}
          </li>
        ))}
        {commit.files.length === 0 && <li class="dim">{t("git-graph.no_file_changes")}</li>}
        {commit.filesTruncated && <li class="dim">{t("git-graph.more_files_capped")}</li>}
      </ul>
    </>
  );
}

export function CheckpointDetails({
  api,
  target,
  hostId,
  ...body
}: {
  api: HubApi;
  target: string;
  hostId: string | null;
  id: string;
  commit: GitGraphCommit;
  onOpenFile: ((path: string) => void) | null;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<{ id: string; state: CheckpointState }>({ id: "", state: { status: "loading" } });
  const id = body.id;
  useEffect(() => {
    let alive = true;
    void loadCheckpoint(api, target, id, remoteHost(hostId) !== null).then((state) => {
      if (alive) setLoaded({ id, state });
    });
    return () => {
      alive = false;
    };
  }, [api, target, hostId, id]);
  return <CheckpointBody {...body} state={loaded.id === id ? loaded.state : { status: "loading" }} />;
}
