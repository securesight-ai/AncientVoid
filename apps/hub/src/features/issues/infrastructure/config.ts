/**
 * EPIC-P106 T106.65 — Config-Felder von `issues` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const issuesConfig = {
  /** EPIC-P73 (ADR-0094): Issue-Session-Bridge — der Hub pollt outbound nach
   * gelabelten Issues und startet dafür je eine Session. Ohne Sektion bleibt
   * alles beim alten Zustand; das Label ist das Freigabe-Gate (PRD §8.5). */
  issues: z.object({
    repo: z.string().regex(/^[^\s/]+\/[^\s/]+$/, "repo muss owner/name sein"),
    /** GitHub-Token als Dateireferenz (erste Zeile) — nie in der Config
     * selbst. Optional: fehlt die Angabe, greift forge.github.tokenFile
     * (parallele Forge-Verknüpfung, ADR-0094). */
    tokenFile: z.string().min(1).optional(),
    triggerLabel: z.string().min(1).max(64).default("session"),
    adapter: z.string().min(1),
    project: z.string().min(1),
    model: z.string().optional(),
    pollIntervalMs: z.number().int().min(10_000).max(3_600_000).default(60_000),
  }).optional(),
};
