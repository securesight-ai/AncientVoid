import { z } from "zod";

/**
 * Eigenes Config-Schema (ADR-0146 / T101.14). Vault hat heute keinen
 * `hub.config.json`-Block; das Schema ist der Anker für die spätere
 * Zusammensetzung in main (T101.29). Laufzeitlimits bleiben die
 * Contracts-Konstanten — Produktverhalten unverändert.
 */
export const VaultFeatureConfigSchema = z.object({}).strict().default({});

export type VaultFeatureConfig = z.infer<typeof VaultFeatureConfigSchema>;
