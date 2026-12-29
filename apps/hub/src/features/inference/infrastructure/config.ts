/**
 * EPIC-P106 T106.65 — Config-Felder von `inference` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";
import { InferenceEngineKind, InferenceGateConfig } from "@ancientvoid/contracts";

export const inferenceConfig = {
  /**
   * EPIC-P79 (ADR-0125): Token-Tempo der Inferenz-Engines fuer die Seite
   * "Inferenz". Eigene, engmaschigere Spur als `aiMetrics` (P59): Request-
   * Historie plus Verteilungen. Ohne Abschnitt: leere Quellen-Liste, die Seite
   * erklaert die Konfiguration. Schluessel nur als Dateireferenz (ADR-0011).
   */
  inference: z
    .object({
      intervalSec: z.number().int().min(1).max(300).default(2),
      /** Aufbewahrungs- und Berechnungsfenster der Request-Historie (K7: JSONL). */
      windowHours: z.number().int().min(1).max(720).default(72),
      /** Prefill-Perzentile rechnen nur ab dieser Zahl *gelesener* Token. */
      minReadPrefill: z.number().int().min(0).max(200_000).default(4_000),
      engines: z
        .array(
          z.object({
            id: z
              .string()
              .min(1)
              .max(64)
              .regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)
              .optional(),
            /** ADR-0184: offener Name; der Adapter in der Registry des Hubs entscheidet, was die Art kann. */
            kind: InferenceEngineKind,
            url: z.string().url(),
            label: z.string().min(1).max(80).optional(),
            apiKeyFile: z.string().min(1).optional(),
          }),
        )
        .max(16)
        .default([]),
      /**
       * BUG-0272 (ADR-0116): Pforte pro Modell-Endpoint. Ein Einzelslot-Dienst wie
       * Strata teilt sich EINEN Kontext (hier 262 144 Token) mit allen Sitzungen;
       * ohne Pforte verdrängen sie sich gegenseitig im KV und melden
       * Kontextüberlauf. Nur gelistete Endpoints werden gedeckelt — Cloud-Provider
       * haben das Problem nicht und bleiben ungedeckelt.
       */
      gate: InferenceGateConfig.optional(),
    })
    .optional(),
};
