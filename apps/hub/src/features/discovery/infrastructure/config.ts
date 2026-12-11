/**
 * EPIC-P106 T106.65 — Config-Felder von `discovery` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const discoveryConfig = {
  /**
   * T5.3 / ADR-0012: optional overrides for read-only session scans.
   * Omitted paths use ~/.claude and the Cursor user dir when those
   * directories exist. A set path that is missing stays visible as
   * unsupported-format instead of being skipped.
   */
  discovery: z
    .object({
      claudeDir: z.string().min(1).optional(),
      /** EPIC-P15 T15.4: the claude CLI whose `agents --json` says what is open at the PC. */
      claudeCommand: z.string().min(1).default("claude"),
      cursorUserDir: z.string().min(1).optional(),
      opencodeDataDir: z.string().min(1).optional(),
      /** ADR-0041: session stores of pi, oh-my-pi (omp) and maki; default = the tools' own locations. */
      piDir: z.string().min(1).optional(),
      ompDir: z.string().min(1).optional(),
      makiDir: z.string().min(1).optional(),
      /** EPIC-P34 T34.8: Codex-Rollouts (`~/.codex/sessions`) und Hermes (`~/.hermes`, darin `state.db`). */
      codexDir: z.string().min(1).optional(),
      hermesDir: z.string().min(1).optional(),
      /** EPIC-P35 T35.5: GitHub Copilot CLI (`~/.copilot`, darin `session-store.db`). */
      copilotDir: z.string().min(1).optional(),
    })
    .prefault({}),
};
