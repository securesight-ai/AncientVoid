import type { MediaJob, MediaStep, TranscriptSegment } from "@ancientvoid/contracts";
import type { MediaIo } from "./ports.ts";
import type { MediaJobsOptions } from "./jobs-options.ts";
import type { ToolRunner } from "./tools.ts";

/**
 * EPIC-P112 T112.25: gemeinsame Typen der Job-Schritte (jobs-ingest / jobs-analyze).
 */

export interface MediaStepCtx {
  io: MediaIo;
  opts: MediaJobsOptions;
  run: ToolRunner;
  jobDir(id: string): string;
  get(id: string): MediaJob | undefined;
  patch(id: string, fn: (job: MediaJob) => MediaJob): MediaJob;
  egress(id: string, step: MediaStep, url: string, own: boolean): void;
  progress(id: string, step: MediaStep, progress: number, detail?: string): void;
  source(dir: string): Promise<string>;
  readJson<T>(id: string, name: string): Promise<T | null>;
  writeJson(id: string, name: string, value: unknown): Promise<void>;
}

export type StepOutcome = { detail: string; via?: string | null; skipped?: boolean };

export interface FetchMeta {
  title: string | null;
  durationSec: number | null;
  url: string | null;
  subtitles: "Untertitel" | "automatische Untertitel" | null;
  language: string | null;
}

export interface Probe {
  durationSec: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

export interface StoredTranscript {
  segments: TranscriptSegment[];
  via: string | null;
  language: string | null;
}
