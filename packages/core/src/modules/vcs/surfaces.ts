import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { VcsProviderId, VcsSurface, VcsSurfacesReport } from "@ancientvoid/contracts";
import { parseEntireOrigin } from "../entire/index.ts";
import { parseRemoteUrl, remoteUrl } from "../forge/index.ts";

/** Spiegel von `VCS_ABBREV` im Contract — lokal, damit kein Barrel-Zyklus Vitest/Node trifft. */
const ABBREV: Record<VcsProviderId, string> = {
  git: "git",
  gitlab: "gl",
  github: "gh",
  entire: "et",
};

const execFileAsync = promisify(execFile);

export interface VcsSurfacesInput {
  /** Absoluter Workdir der Session bzw. Projektwurzel. */
  root: string;
  /** Ob die Session bereits einen Forge-MR verknüpft hat. */
  forgeLinked?: boolean;
}

async function isGitWorkTree(root: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", root, "rev-parse", "--is-inside-work-tree"], {
      timeout: 5_000,
      maxBuffer: 64 * 1024,
    });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

function isGithubHost(host: string): boolean {
  return /(^|\.)github\.com$/i.test(host);
}

function isGitlabHost(host: string): boolean {
  return /gitlab/i.test(host);
}

function webUrl(host: string, projectPath: string): string {
  return `https://${host}/${projectPath}`;
}

/**
 * Verfügbare Versionsflächen für ein Repo. Nur was wirklich angebunden ist —
 * leere Liste = kein Git / kein erkennbarer Provider.
 */
export async function listVcsSurfaces(input: VcsSurfacesInput): Promise<VcsSurfacesReport> {
  const surfaces: VcsSurface[] = [];
  if (!(await isGitWorkTree(input.root))) return { surfaces };

  surfaces.push({
    id: "git",
    abbrev: ABBREV.git,
    open: { mode: "session-tab", tab: "git" },
    externalUrl: null,
  });

  const origin = await remoteUrl(input.root);
  let host: string | null = null;
  let projectPath: string | null = null;
  let external: string | null = null;
  if (origin) {
    try {
      const id = parseRemoteUrl(origin);
      host = id.host;
      projectPath = id.projectPath;
      external = webUrl(id.host, id.projectPath);
    } catch {
      host = null;
    }
  }

  const forgeLinked = input.forgeLinked === true;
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

  if (origin && parseEntireOrigin(origin)) {
    surfaces.push({
      id: "entire",
      abbrev: ABBREV.entire,
      open: { mode: "session-tab", tab: "git" },
      externalUrl: external,
    });
  }

  return { surfaces };
}
