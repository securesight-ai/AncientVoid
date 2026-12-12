import type { AttachmentGriff, MediaLimits } from "@ancientvoid/contracts";
import type { GeminiModel, OpenAiModel, WhisperServer } from "./models.ts";
import type { MediaIo } from "./ports.ts";
import type { ToolRunner } from "./tools.ts";

/**
 * EPIC-P10.5 (ADR-0030): media jobs options.
 * EPIC-P112 T112.25: aus jobs.ts herausgezogen (Zyklus jobs ↔ pipeline vermeiden).
 */
export interface MediaJobsOptions {
  dir: string;
  attachments: AttachmentGriff;
  /** whisper-server for speech (P10, ADR-0028). */
  stt?: WhisperServer | undefined;
  /** Local model for chapters and summary (llama.cpp). */
  summaryModel?: OpenAiModel | undefined;
  /** Local vision model (llama.cpp with mmproj) for frame descriptions. */
  vision?: OpenAiModel | undefined;
  /** Gemini — used only by jobs that allow the cloud. */
  gemini?: () => GeminiModel | undefined;
  run?: ToolRunner;
  ytDlp?: string;
  keepSource?: boolean;
  limits?: Partial<MediaLimits>;
  tessdataDir?: string | undefined;
  log?: (message: string, meta?: Record<string, unknown>) => void;
  /** Datei-/Prozess-I/O — Default setzt die Feature-Tür. */
  io?: MediaIo;
}

/**
 * OCR on camera frames reads noise ("p ! .' | 3 . L b"): a line stays only
 * when at least half of its tokens look like words (messlauf 2026-09-24).
 */
export function cleanOcr(text: string | null | undefined): string | null {
  const lines = (text ?? "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => {
      const tokens = l.split(" ").filter(Boolean);
      const words = tokens.filter((w) => /^[\p{L}][\p{L}\p{N}.\-']{2,}[.,:;!?]?$/u.test(w)).length;
      return words >= 2 && words / tokens.length >= 0.5;
    });
  const t = lines.join("\n").trim();
  return t.replace(/[^\p{L}\p{N}]/gu, "").length >= 8 ? t.slice(0, 2000) : null;
}
