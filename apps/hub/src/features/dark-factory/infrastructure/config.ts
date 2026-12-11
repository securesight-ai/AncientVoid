/**
 * EPIC-P106 T106.65 — Config-Felder von `dark-factory` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { DarkFactoryConfig } from "./config-schema.ts";

export const darkFactoryConfig = {
  /** EPIC-P91 (ADR-0129): Dark Factory — Vorgabe aus. */
  darkFactory: DarkFactoryConfig.prefault({}),
};
