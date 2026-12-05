import type { GitGraphReport } from "@ancientvoid/contracts";

/** Öffentliche API des Git-Graph-Features (ADR-0071): der Commit-DAG eines Ordners. */
export interface GitGraphApi {
  build(root: string, maxCommits?: number): Promise<GitGraphReport>;
}
