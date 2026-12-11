/**
 * EPIC-P106 T106.65 — Config-Felder von `media` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const mediaConfig = {
  /** T9.2 (ADR-0027): local model for text commands and text edits;
   * absent → the gatekeeper's model, if any. Never a cloud fallback. */
  assistant: z
    .object({ model: z.object({ url: z.string().url(), model: z.string().min(1).default("qwen3-coder"), apiKeyFile: z.string().optional() }).optional() })
    .default({}),
  /** EPIC-P10.5 (ADR-0030): video analysis. Speech uses `stt`, chapters and
   * summary the assistant model; `vision` is an optional local image model
   * (llama.cpp with mmproj, OpenAI API). Gemini only per job, when allowed. */
  media: z
    .object({
      enabled: z.boolean().default(true),
      ytDlp: z.string().default("yt-dlp"),
      /** Keep the downloaded/uploaded video after the analysis (default: delete). */
      keepSource: z.boolean().default(false),
      maxDurationSec: z.number().int().min(10).max(4 * 3600).default(30 * 60),
      maxBytes: z.number().int().min(1024 * 1024).max(4 * 1024 * 1024 * 1024).default(500 * 1024 * 1024),
      maxFrames: z.number().int().min(1).max(200).default(24),
      vision: z.object({ url: z.string().url(), model: z.string().min(1), apiKeyFile: z.string().optional() }).optional(),
    })
    .prefault({}),
};
