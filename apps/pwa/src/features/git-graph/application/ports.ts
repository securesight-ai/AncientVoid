/** Port-Typen für git-graph (T112.94). */
import type { EntireCheckpoint, EntireResult, EntireTimeline, EntireTrails, GitGraphReport } from "@ancientvoid/contracts";

export interface GitGraphApiPort {
  gitGraph(target: string): Promise<GitGraphReport>;
  entireTrails(target: string): Promise<EntireResult<EntireTrails>>;
  entireTimeline(target: string, trail: number, branch: string): Promise<EntireResult<EntireTimeline>>;
  entireCheckpoint(target: string, id: string): Promise<EntireResult<EntireCheckpoint>>;
}
