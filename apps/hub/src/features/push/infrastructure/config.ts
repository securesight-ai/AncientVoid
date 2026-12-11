/**
 * EPIC-P106 T106.65 — Config-Felder von `push` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const pushConfig = {
  /** T8.3 (ADR-0026): VAPID contact the push services see. */
  push: z.object({ subject: z.string().regex(/^(mailto:|https:)/).default("mailto:ancientvoid@localhost") }).prefault({}),
};
