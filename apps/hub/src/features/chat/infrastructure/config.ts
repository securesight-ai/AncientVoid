/**
 * Chat-Fassade WP1 — Config-Feld `chat` (Teilschema der Hub-Config).
 * Wie bei anderen Features: `composition/config.ts` reiht es in `HubConfig` ein.
 *
 * `enabled` ist standardmäßig `false`: ein Hub ohne dieses Feld verhält sich exakt wie
 * bisher. Sind bei `enabled: true` Adapter oder Projekt falsch, startet der Hub nicht —
 * die Prüfung liegt in `composition/chat.ts` und nennt den Grund in einem Satz.
 */
import { z } from "zod";

export const chatConfig = {
  chat: z
    .object({
      enabled: z.boolean().default(false),
      adapter: z.string().min(1).optional(),
      project: z.string().min(1).optional(),
      model: z.string().nullable().optional(),
    })
    .nullable()
    .default(null),
};
export type ChatConfigFile = z.infer<(typeof chatConfig)["chat"]>;
