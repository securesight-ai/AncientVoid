import type { PromptRecommendation, RewriteEngine, SkippedEngine } from "@ancientvoid/contracts";

/** Port: Composer-HTTP (presentation/application, nicht infrastructure/). */
export interface ComposerClient {
  enhancePrompt(
    adapter: string,
    project: string,
    text: string,
  ): Promise<{
    enhanced: string;
    costUsd?: number;
    latencyMs: number;
    engine?: RewriteEngine;
    skipped?: SkippedEngine[];
  }>;
  recommendPrompt(project: string, text: string): Promise<PromptRecommendation | null>;
  saveArtifact(body: {
    project: string;
    kind: PromptRecommendation["kind"];
    name: string;
    description: string;
    draft: string;
  }): Promise<{ path: string }>;
  recordOptimizerFeedback(entry: {
    adapter: string;
    project: string;
    original: string;
    enhanced: string;
    decision: "accepted" | "rejected";
    costUsd?: number;
    latencyMs: number;
    engine?: string;
  }): Promise<{ ok: boolean }>;
  localImageFile(path: string): Promise<File>;
}

export type EnhancePreview = {
  original: string;
  enhanced: string;
  costUsd?: number;
  latencyMs: number;
  engine?: RewriteEngine;
  skipped?: SkippedEngine[];
};
