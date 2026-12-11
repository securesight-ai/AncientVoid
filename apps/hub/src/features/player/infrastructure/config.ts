/**
 * EPIC-P106 T106.65 — Config-Felder von `player` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const playerConfig = {
  /** EPIC-P104 (ADR-0147): Medien-Hub — cliamp ist eine externe, versionierte
   * Abhängigkeit; `enabled` steuert nur die Brücke, nicht das Programm. */
  player: z
    .object({
      enabled: z.boolean().default(true),
      /** cliamp-Kommando (PATH oder absolut); argv-Aufruf, keine Shell. */
      command: z.string().default("cliamp"),
      /** Der Daemon gehört cliamp — wir starten ihn maximal einmal mit Backoff (AC-P104-1). */
      startDaemon: z.boolean().default(true),
    })
    .prefault({}),
};
