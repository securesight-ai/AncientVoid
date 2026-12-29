/**
 * EPIC-P95 — Config-Feld der Anbieterkonten; `composition/config.ts` setzt es zu `HubConfig` zusammen.
 */
import { z } from "zod";

export const harnessConfig = {
  accountQuota: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]{1,40}$/),
        kind: z.enum(["zai", "deepseek"]),
        label: z.string().min(1).max(60),
        url: z.string().url(),
        apiKeyFile: z.string().min(1).optional(),
      }),
    )
    .max(8)
    .default([]),
};
