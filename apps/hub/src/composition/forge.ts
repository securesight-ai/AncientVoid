import {
  commitsAhead,
  currentBranch,
  headSha,
  parseMrUrl,
  parseRemoteUrl,
  pushBranch,
  remoteBranchSha,
  remoteUrl,
} from "../features/forge/infrastructure/git.ts";
import type { ForgeGit } from "../features/forge/application/ports.ts";
import { createForgeFeature } from "../features/forge/index.ts";
import type { ForgeServiceApi } from "../features/forge/application/ports.ts";

/**
 * EPIC-P106 T106.49 (Weg B1, ADR-0146): der Forge-Dienst gehört dem Feature, die Instanz besitzt
 * die Composition. Config-Werte (glab-Kommando, Host, Token-Datei) bleiben hier; ein unlesbares
 * Token failt laut beim Boot (EPIC-P37, ADR-0056 §6) — nie still.
 */
export interface ForgeWiring {
  dataRoot: string;
  gitlab: { command: string; host?: string | undefined; tokenFile?: string | undefined };
}

export function wireForge(wiring: ForgeWiring): ForgeServiceApi {
  return createForgeFeature({ dataRoot: wiring.dataRoot, gitlab: wiring.gitlab }).service;
}

/** T106.65: Git-Plumbing für Forge-Routen (früher core/platform/git). */
export function forgeGit(): ForgeGit {
  return { parseRemoteUrl, parseMrUrl, remoteUrl, currentBranch, headSha, commitsAhead, remoteBranchSha, pushBranch };
}
