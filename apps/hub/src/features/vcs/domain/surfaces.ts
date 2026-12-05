import type { VcsProviderId, VcsSurface, VcsSurfacesReport } from "@ancientvoid/contracts";

/** Spiegel von `VCS_ABBREV` im Contract — lokal, damit kein Barrel-Zyklus Vitest/Node trifft. */
const ABBREV: Record<VcsProviderId, string> = {
  git: "git",
  gitlab: "gl",
  github: "gh",
  entire: "et",
};

function isGithubHost(host: string): boolean {
  return /(^|\.)github\.com$/i.test(host);
}

function isGitlabHost(host: string): boolean {
  return /gitlab/i.test(host);
}

export function webUrl(host: string, projectPath: string): string {
  return `https://${host}/${projectPath}`;
}

/** Was der Ablauf über die Herkunft eines Git-Worktrees ermittelt hat, bevor die Regeln entscheiden. */
interface VcsOriginFacts {
  /** Host des Remotes; null ohne Origin oder wenn die URL nicht deutbar war. */
  host: string | null;
  /** Projektpfad des Remotes ohne .git; nur gesetzt, wenn `host` gesetzt ist. */
  projectPath: string | null;
  /** Web-URL des Remotes oder null. */
  externalUrl: string | null;
  /** Ob die Session bereits einen Forge-MR verknüpft hat. */
  forgeLinked: boolean;
  /** Ob der Origin auf ein Entire-Repo zeigt; ohne Origin falsch. */
  entire: boolean;
}

/**
 * Verfügbare Versionsflächen eines Git-Worktrees — nur was wirklich angebunden ist.
 * Reihenfolge: git, gitlab, github, entire.
 */
export function surfacesFor(facts: VcsOriginFacts): VcsSurfacesReport {
  const { host, projectPath, forgeLinked, entire } = facts;
  const external = facts.externalUrl;
  const surfaces: VcsSurface[] = [
    {
      id: "git",
      abbrev: ABBREV.git,
      open: { mode: "session-tab", tab: "git" },
      externalUrl: null,
    },
  ];

  if (forgeLinked || (host !== null && isGitlabHost(host))) {
    surfaces.push({
      id: "gitlab",
      abbrev: ABBREV.gitlab,
      open: { mode: "session-tab", tab: "forge" },
      externalUrl: external,
    });
  }

  if (host !== null && isGithubHost(host) && projectPath) {
    surfaces.push({
      id: "github",
      abbrev: ABBREV.github,
      open: { mode: "external" },
      externalUrl: external,
    });
  }

  if (entire) {
    surfaces.push({
      id: "entire",
      abbrev: ABBREV.entire,
      open: { mode: "session-tab", tab: "git" },
      externalUrl: external,
    });
  }

  return { surfaces };
}
