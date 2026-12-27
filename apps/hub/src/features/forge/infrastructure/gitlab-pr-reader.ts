import { fetchAllPages, GitLabApiError, type GlabRunner } from "../application/gitlab-client.ts";
import { fetchPipelines, mapMr, resolveProject } from "../application/gitlab-reader.ts";
import { ForgeReadError, type PullRequestError } from "../application/pull-requests.ts";
import type { BranchPrReader, PrCandidate } from "../application/ports.ts";

/**
 * EPIC-P123 T123.3 / ADR-0163: GitLab-Leser über den bestehenden glab-Weg (Projekt auflösen, MRs am
 * Quellzweig, Pipelines je MR) — nur lesen. Der Runner kommt vom Forge-Dienst und trägt Host und Token.
 */

const TITLE_MAX_CHARS = 200;

const CI_RED: Record<string, true> = { failed: true, canceled: true };
const CI_GREEN: Record<string, true> = { success: true, skipped: true };

/** CI des PRs aus der jüngsten Pipeline des Zweigs; läuft sie noch oder wartet sie, ist die Lage offen. */
export function mapPipelineCi(status: string): PrCandidate["ci"] {
  if (status in CI_RED) return "red";
  if (status in CI_GREEN) return "green";
  return "pending";
}

/** Fehler des glab-Wegs auf die Klassen des PR-Zustands — ein Abbruch nach dem Zeitlimit bleibt eines. */
function toReadError(err: unknown): ForgeReadError {
  if (err instanceof ForgeReadError) return err;
  if (err instanceof GitLabApiError) {
    const kind: PullRequestError = err.killed
      ? "timeout"
      : err.kind === "rate_limit"
        ? "rate-limited"
        : err.kind === "network"
          ? "offline"
          : err.kind === "auth" || err.kind === "missing"
            ? "no-credentials"
            : "failed";
    return new ForgeReadError(kind, err.message);
  }
  return new ForgeReadError(err instanceof Error && "killed" in err && err.killed === true ? "timeout" : "failed", String(err));
}

/** Der Leser; `run` ist der glab-Läufer des Forge-Dienstes (Host und Token stecken in seiner Umgebung). */
export function gitlabPrReader(run: GlabRunner, host: string): BranchPrReader {
  // Jeder Abruf über den Läufer des Forge-Dienstes; sein Fehlschlag trägt sofort seine Klasse.
  const guarded: GlabRunner = (argv, opts) =>
    run(argv, opts).catch((err: unknown) => {
      throw toReadError(err);
    });
  return {
    read: async ({ projectPath, branch }) => {
      const project = await resolveProject(guarded, projectPath);
      const base = { host, projectId: project.projectId, projectPath: project.projectPath };
      const { items } = await fetchAllPages<Record<string, unknown>>(guarded, `projects/${project.projectId}/merge_requests`, {
        extraQuery: { state: "all", source_branch: branch },
        perPage: 20,
        maxPages: 1,
      });
      const summaries = items.map((raw) => {
        const mrIid = typeof raw.iid === "number" && Number.isInteger(raw.iid) ? raw.iid : 0;
        if (mrIid <= 0) throw new ForgeReadError("failed", `GitLab-Antwort ohne MR-Nummer (iid) für den Zweig ${branch}`);
        return mapMr({ ...base, mrIid }, raw);
      });
      // Pipelines je MR parallel: ein langsamer MR hält die anderen nicht auf.
      return Promise.all(
        summaries.map(async (summary) => {
          const pipelines = await fetchPipelines(guarded, summary.ref, branch);
          return {
            number: summary.ref.mrIid,
            title: summary.title.slice(0, TITLE_MAX_CHARS),
            open: summary.state === "opened",
            merged: summary.state === "merged",
            updatedAt: summary.updatedAt,
            ci: pipelines[0] === undefined ? null : mapPipelineCi(pipelines[0].status),
          };
        }),
      );
    },
  };
}
