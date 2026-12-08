// ADR-0094 (EPIC-P73): reine Typen der Issue-Session-Bridge — reine Regeln und Typen, kein node:*.

/** ADR-0094: Issue-Sicht des REST-Clients — nur was die Bridge braucht. */
export interface IssueView {
  number: number;
  title: string;
  body: string | null;
  labels: string[];
  url: string;
  updatedAt: string;
}

/** Letzter Run je Workflow — Grundlage der ExternalJobInfo-Anzeige (kein Log-Dump). */
export interface WorkflowRunView {
  workflow: string;
  runName: string;
  status: string;
  conclusion: string | null;
  event: string;
  url: string;
  atUtc: string;
}

/** ADR-0094 (EPIC-P73): Konfiguration der Bridge aus der `issues`-Sektion.
 * Der Token selbst lebt im GitHubClient (issues.tokenFile oder
 * forge.github.tokenFile) — hier nur, was die Bridge direkt betrifft. */
export interface IssueBridgeConfig {
  repo: string;
  tokenFile?: string;
  triggerLabel: string;
  adapter: string;
  project: string;
  model?: string;
  pollIntervalMs?: number;
}

export type BridgeOutcome = "succeeded" | "failed" | "timeout" | "cancelled" | "unknown";

export type BridgeEntry = {
  issue: number;
  title: string;
  url: string;
  sessionId: string;
  state: "dispatched" | "settled";
  outcome?: BridgeOutcome;
  atUtc: string;
  settledAtUtc?: string;
};

