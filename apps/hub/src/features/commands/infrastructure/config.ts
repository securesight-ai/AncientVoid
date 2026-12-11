/**
 * EPIC-P106 T106.65 — Config-Felder von `commands` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";
import { ActionDefinition } from "@ancientvoid/contracts";

export const commandsConfig = {
  /** T7.6: registered actions (tests, tools) offered in every session,
   * next to the built-in git reads and the project's own test command. */
  actions: z.array(ActionDefinition).default([]),
};
