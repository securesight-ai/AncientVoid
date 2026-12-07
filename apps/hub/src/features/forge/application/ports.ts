import type { MrUrlIdentity, RemoteIdentity } from "@ancientvoid/contracts";

/**
 * EPIC-P106 T106.49 (Weg B1, D1): das forge-Feature kennt kein `@ancientvoid/core`. Das Git-Plumbing
 * (remote, branch, sha, push) gehört dem Kern und wird als Hafen gereicht — verdrahtet in der
 * Composition. Beschrieben sind nur die Verfahren, die die Forge-Fläche braucht.
 */
export interface ForgeGit {
  parseRemoteUrl(url: string): RemoteIdentity;
  parseMrUrl(url: string): MrUrlIdentity;
  remoteUrl(workdir: string): Promise<string | null>;
  currentBranch(workdir: string): Promise<string | null>;
  headSha(workdir: string): Promise<string | null>;
  commitsAhead(workdir: string, baseRef: string, max?: number): Promise<Array<{ sha: string; subject: string }>>;
  remoteBranchSha(workdir: string, branch: string): Promise<string | null>;
  pushBranch(workdir: string, branch: string): Promise<void>;
}
