/**
 * EPIC-P106 T106.65 — Config-Felder von `gatekeeper` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const gatekeeperConfig = {
  /** T7.9 (ADR-0024): System-1 gatekeeper for tool requests. The rules
   * always run; `model` adds a local llama.cpp judgement (OpenAI API). */
  gatekeeper: z
    .object({
      enabled: z.boolean().default(true),
      model: z
        .object({
          url: z.string().url(),
          model: z.string().min(1).default("qwen3-coder"),
          /** File with the API key (first line) — not in the config. */
          apiKeyFile: z.string().optional(),
        })
        .optional(),
      timeoutMs: z.number().int().min(500).max(60_000).default(8000),
      minConfidence: z.number().min(0).max(1).default(0.8),
    })
    .prefault({}),
};
