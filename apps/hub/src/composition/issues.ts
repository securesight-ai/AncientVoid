/**
 * EPIC-P106 T106.21 — Composition-Bindung für issues (ADR-0146): die access-Kante
 * (`isProjectPathAllowed`) liegt noch in core und wird hier betont; der
 * Sessions-Hafen kommt vom Aufrufer. `@ancientvoid/core` steht hier und nur hier.
 */
import { isProjectPathAllowed } from "@ancientvoid/core";
import { resolve } from "node:path";
import { createIssuesFeature, resolveGitHubTokenFile, type BridgeSessions, type IssueBridgeConfig, type IssueSessionBridge } from "../features/issues/index.ts";
import { GitHubClient } from "../features/issues/infrastructure/github-client.ts";
import { IssueBridgeJournal } from "../features/issues/infrastructure/issue-journal.ts";

export interface IssuesWiringDeps {
  issues: { repo: string; tokenFile?: string | undefined; triggerLabel: string; adapter: string; project: string; model?: string | undefined; pollIntervalMs?: number | undefined } | undefined;
  forge: { github?: { tokenFile?: string | undefined } | undefined } | undefined;
  projectRoots: string[];
  dataDir: string;
  sessions: BridgeSessions;
  logWarn: (line: string) => void;
  logInfo: (line: string) => void;
}

export interface IssuesWiring {
  client?: GitHubClient;
  bridge?: IssueSessionBridge;
  /** Der aufloeste GitHub-Token-Pfad — auch ohne laufende Bridge fuer die Forge-Verknuepfung. */
  ghTokenFile: string | null;
}

/** ADR-0094: ohne `issues`-Sektion bleibt alles beim alten Zustand; ein Projekt
 * außerhalb der projectRoots lässt die Bridge nicht starten (fail loud). */
export async function wireIssues(deps: IssuesWiringDeps): Promise<IssuesWiring> {
  const ghTokenFile = resolveGitHubTokenFile(deps.issues, deps.forge);
  if (!deps.issues) return { ghTokenFile };
  const allowed = await isProjectPathAllowed(deps.issues.project, deps.projectRoots.map((root) => resolve(root)));
  if (!allowed) {
    deps.logWarn(`issues: Projekt ${deps.issues.project} liegt außerhalb der projectRoots — Issue-Session-Bridge startet nicht`);
    return { ghTokenFile };
  }
  if (!ghTokenFile) {
    deps.logWarn("issues: kein GitHub-Token (issues.tokenFile oder forge.github.tokenFile fehlt) — Issue-Session-Bridge startet nicht");
    return { ghTokenFile };
  }
  const client = new GitHubClient(deps.issues.repo, ghTokenFile);
  const config: IssueBridgeConfig = {
    repo: deps.issues.repo,
    ...(deps.issues.tokenFile ? { tokenFile: deps.issues.tokenFile } : {}),
    triggerLabel: deps.issues.triggerLabel,
    adapter: deps.issues.adapter,
    project: deps.issues.project,
    ...(deps.issues.pollIntervalMs !== undefined ? { pollIntervalMs: deps.issues.pollIntervalMs } : {}),
    ...(deps.issues.model ? { model: deps.issues.model } : {}),
  };
  const { bridge } = createIssuesFeature({
    config,
    client,
    journal: new IssueBridgeJournal(resolve(deps.dataDir, "issues")),
    sessions: deps.sessions,
    log: (line) => deps.logInfo(`issue-bridge: ${line}`),
  });
  return { client, bridge, ghTokenFile };
}
