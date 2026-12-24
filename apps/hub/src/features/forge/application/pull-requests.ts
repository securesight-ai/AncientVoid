import type { PullRequestState, RemoteIdentity } from "@ancientvoid/contracts";
import type { BranchPrReader, ForgeGit, ForgeServiceApi, PrCandidate } from "./ports.ts";

/**
 * EPIC-P123 T123.3 / ADR-0163: PR-Zustand eines Zweigs — nur lesen. Der Host kommt aus der Arbeitskopie
 * (Regel 1), je Host ein Leser hinter dem Hafen (Regel 2), gepuffert über den Forge-Dienst (Regel 4).
 * Fehlschläge tragen ihre Klasse; der Hub schreibt nie am Forge.
 */

export type PullRequestError = NonNullable<PullRequestState["error"]>;

/** Fehlerklasse eines Forge-Abrufs — landet sichtbar im Zustand, nie still. */
export class ForgeReadError extends Error {
  readonly kind: PullRequestError;
  constructor(kind: PullRequestError, message: string) {
    super(message);
    this.kind = kind;
  }
}

/** Je Zweig höchstens ein Abruf in diesem Abstand. */
export const PULL_REQUEST_TTL_MS = 60_000;

const UNSUPPORTED: PullRequestState = { outcome: "unknown", number: null, title: null, error: "unsupported-host", ci: null, measuredAt: null };

const at = (iso: string | null): number => (iso === null ? Number.NEGATIVE_INFINITY : Date.parse(iso) || Number.NEGATIVE_INFINITY);

/** Was die Wahl braucht: Nummer, Titel, Zeitpunkt des PRs am Forge. */
export type PrPick = Pick<PrCandidate, "number" | "title" | "updatedAt">;

/** Regel 3: der offene PR gilt, sonst der neueste; kein Kandidat heißt „nie einen PR gegeben“. */
const pick = ({ number, title, updatedAt }: PrCandidate): PrPick => ({ number, title, updatedAt });

export function selectPullRequest(candidates: readonly PrCandidate[]): PrPick | null {
  const newest = (open: boolean) => candidates.filter((c) => c.open === open).reduce<PrCandidate | undefined>((best, c) => (best === undefined || at(c.updatedAt) > at(best.updatedAt) ? c : best), undefined);
  const chosen = newest(true) ?? newest(false);
  return chosen === undefined ? null : pick(chosen);
}

export interface PullRequestReaderDeps {
  git: Pick<ForgeGit, "remoteUrl" | "parseRemoteUrl">;
  readerFor: (host: string) => BranchPrReader | undefined;
  service: Pick<ForgeServiceApi, "cached">;
}

export class PullRequestReader {
  private readonly deps: PullRequestReaderDeps;

  constructor(deps: PullRequestReaderDeps) {
    this.deps = deps;
  }

  async read(args: { workdir: string; branch: string }): Promise<PullRequestState> {
    const remote = await this.deps.git.remoteUrl(args.workdir);
    let identity: RemoteIdentity | null = null;
    if (remote !== null) {
      try {
        identity = this.deps.git.parseRemoteUrl(remote);
      } catch {
        // Unlesbar: kein Forge angebunden — der Grund steht im Zustand.
      }
    }
    const reader = identity === null ? undefined : this.deps.readerFor(identity.host);
    // Kein Remote, unlesbar oder ein Host ohne Leser: derselbe ehrliche Grund — an diesem Forge ist der Hub nicht angebunden.
    if (identity === null || reader === undefined) return UNSUPPORTED;
    let failure: PullRequestError | undefined;
    try {
      const entry = await this.deps.service.cached(
        `pull-request:${identity.host}:${identity.projectPath}:${args.branch}`,
        async () => {
          try {
            return await reader.read({ projectPath: identity.projectPath, branch: args.branch });
          } catch (err) {
            failure = pullRequestError(err);
            throw err;
          }
        },
        { ttlMs: PULL_REQUEST_TTL_MS },
      );
      const chosen = selectPullRequest(entry.data);
      const candidate = chosen === null ? undefined : entry.data.find((c) => c.number === chosen.number);
      const open = candidate?.open === true;
      const merged = candidate?.merged === true;
      return {
        outcome: chosen === null ? "none" : open ? "open" : merged ? "merged" : "closed",
        number: chosen?.number ?? null,
        title: chosen?.title ?? null,
        error: failure ?? null,
        ci: candidate?.ci ?? null,
        measuredAt: entry.fetchedAt,
      };
    } catch (err) {
      return { outcome: "unknown", number: null, title: null, error: failure ?? pullRequestError(err), ci: null, measuredAt: null };
    }
  }
}

/** Klasse einer gescheiterten Messung: was der Leser nannte, ein Abbruch als Zeitlimit, sonst „gescheitert“. */
export function pullRequestError(err: unknown): PullRequestError {
  if (err instanceof ForgeReadError) return err.kind;
  return err instanceof Error && "killed" in err && err.killed === true ? "timeout" : "failed";
}

/** Regel 1 und 2: `github.com` an GitHub, `gitlab.com` oder der konfigurierte Host an GitLab, sonst niemand. */
export function branchReaderFor(readers: { github: BranchPrReader; gitlab: BranchPrReader; gitlabHost?: string | undefined }, host: string): BranchPrReader | undefined {
  if (host === "github.com") return readers.github;
  if (host === "gitlab.com" || (readers.gitlabHost !== undefined && host === readers.gitlabHost.toLowerCase())) return readers.gitlab;
  return undefined;
}