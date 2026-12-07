/**
 * EPIC-P106 T106.21 — features/issues (ADR-0146): Issue-Session-Bridge aus core.
 * Die Fabrik hat genau einen Hafen-Parameter; gebunden wird nur in composition/issues.ts.
 */
import { IssueSessionBridge } from "./application/bridge.ts";
import type { BridgeClient, BridgeSessions, IssuesJournal } from "./application/ports.ts";
import type { IssueBridgeConfig } from "./domain/types.ts";

export interface IssuesFeatureDeps {
  config: IssueBridgeConfig;
  client: BridgeClient;
  journal: IssuesJournal;
  sessions: BridgeSessions;
  log: (line: string) => void;
}

export interface IssuesFeature {
  bridge: IssueSessionBridge;
}

export { IssueSessionBridge };

export function createIssuesFeature(deps: IssuesFeatureDeps): IssuesFeature {
  return {
    bridge: new IssueSessionBridge(deps.config, {
      client: deps.client,
      journal: deps.journal,
      sessions: deps.sessions,
      log: deps.log,
    }),
  };
}

// Re-exports fuer Tests und Composition (D3): Fabrik plus die bisherige API-Oberflaeche.
export { buildIssuePrompt } from "./domain/prompt.ts";
export { resolveGitHubTokenFile } from "./domain/token.ts";
export type { IssueBridgeConfig, IssueView } from "./domain/types.ts";
export type { BridgeClient, BridgeSessions } from "./application/ports.ts";
