/**
 * EPIC-P123 T123.3 / ADR-0163: Composition-Bindung des PR-Zustands. Der Host kommt aus der Arbeitskopie der
 * Session; gelesen wird nur, im Hintergrund, je Session alle 60 s und je Zweig höchstens ein Abruf.
 * GitHub und GitLab bringen ihre Leser mit (forge), Git und der Arbeitsstand kommen aus den anderen Features.
 */
import { MAIN_SYNC_DEFAULTS, PULL_REQUEST_NOT_MEASURED, type PullRequestState } from "@ancientvoid/contracts";
import type { SessionsApi } from "../features/sessions/application/api.ts";
import { failedPullRequest, SessionSampler, type WorkStateLookup } from "../features/sessions/index.ts";
import { PULL_REQUEST_TTL_MS, PullRequestReader, branchReaderFor } from "../features/forge/application/pull-requests.ts";
import type { ForgeGit, ForgeServiceApi } from "../features/forge/application/ports.ts";
import { gitlabPrReader } from "../features/forge/infrastructure/gitlab-pr-reader.ts";
import { ghRunnerFromConfig, githubPrReader } from "../features/forge/infrastructure/github-pr-reader.ts";
import { isDisabled } from "./disabled/unavailable.ts";
import { resolveMainBranch, type WorkspaceFeature } from "../features/workspace/index.ts";

export interface PullRequestsWiring {
  sessions: SessionsApi;
  /** Fehlt er oder ist er abgeschaltet, gilt an jedem Forge: nicht angebunden. */
  forge?: ForgeServiceApi | undefined;
  git: ForgeGit;
  workStates: WorkStateLookup;
  workspace: WorkspaceFeature;
  /** `forge.gitlab.host` aus der Config — der zweite GitLab-Host neben `gitlab.com`. */
  gitlabHost?: string | undefined;
  /** `forge.github.tokenFile` aus der Config; fehlt sie, gilt das angemeldete `gh` des Betriebsnutzers. */
  githubTokenFile?: string | undefined;
}

export function wirePullRequests(deps: PullRequestsWiring): SessionSampler<PullRequestState> {
  const settingsOf = deps.workspace.api.mainSync?.resolver() ?? (() => MAIN_SYNC_DEFAULTS);
  const { forge, git, gitlabHost } = deps;
  // Fehlt der Dienst, wird kein Leser gebaut: kein `gh` mit Token, kein Abruf — nur der Grund.
  const live = forge !== undefined && !isDisabled(forge) ? forge : undefined;
  // Ein unlesbares GitHub-Token failt hier laut beim Boot (ADR-0056 §6) — nur, wenn der Dienst angebunden ist.
  const github = live === undefined ? undefined : githubPrReader(ghRunnerFromConfig({ tokenFile: deps.githubTokenFile }));
  const reader =
    live === undefined || github === undefined
      ? undefined
      : new PullRequestReader({
          git,
          service: live,
          readerFor: (host) => branchReaderFor({ github, gitlab: gitlabPrReader(live.run, host), gitlabHost }, host),
        });
  return new SessionSampler({
    initial: PULL_REQUEST_NOT_MEASURED,
    intervalMs: PULL_REQUEST_TTL_MS,
    sessions: () => deps.sessions.list(),
    workdirOf: (sessionId) => deps.sessions.workdirOf(sessionId),
    failed: failedPullRequest,
    measure: async (record) => {
      const workdir = deps.sessions.workdirOf(record.id) ?? record.project;
      const workState = deps.workStates.get(record.id);
      // Nur was einen PR haben kann: auf einem Zweig (kein losgelöster Kopf) …
      const branch = workState.outcome === "measured" ? await git.currentBranch(workdir).catch(() => null) : null;
      if (branch === null) return PULL_REQUEST_NOT_MEASURED;
      // … mit eigenen Commits oder einem eigenen Zweig (nicht der Hauptzweig).
      const mainBranch = await resolveMainBranch(workdir, settingsOf(record.project), deps.workspace.io).catch(() => null);
      if ((workState.ahead ?? 0) <= 0 && branch === mainBranch) return PULL_REQUEST_NOT_MEASURED;
      if (reader === undefined) return { ...PULL_REQUEST_NOT_MEASURED, error: "unsupported-host" };
      return reader.read({ workdir, branch });
    },
  });
}
