/**
 * EPIC-P106 T106.65 — Config-Felder von `aimetrics` (vorher `core/platform/config.ts`); Teilschema der Hub-Config.
 * `composition/config.ts` setzt sie zu `HubConfig` zusammen, in unveränderter Feldreihenfolge.
 */
import { z } from "zod";

export const aimetricsConfig = {
  aiMetrics: z
    .object({
      intervalSec: z.number().int().min(2).max(3600).default(10),
      /** Fenster für p50/p95 (ADR-0078: eigene Samples, keine Histogramme). */
      windowSec: z.number().int().min(60).max(86_400).default(900),
      retentionSamples: z.number().int().min(60).max(50_000).default(5400),
      hostProbe: z.boolean().default(true),
      servers: z
        .array(
          z.object({
            url: z.string().url(),
            label: z.string().min(1).max(60).optional(),
            apiKeyFile: z.string().min(1).optional(),
            /** BUG-0278: Zähler-Endpunkt, wenn das Gateway hinter `url` kein `/metrics` durchreicht. */
            metricsUrl: z.string().url().optional(),
            /** Halogen-Serverlog für Prefill/Decode t/s (ADR-0078 Nachtrag). */
            halogenLog: z.string().min(1).optional(),
          }),
        )
        .max(20)
        .default([]),
      /**
       * Peer-Hub-Reports in GET /api/aimetrics mergen (Fleet, ADR-0078 Nachtrag).
       * Default an: jeder Hub misst lokal; Home-Hub zeigt auch Peer-Quellen.
       */
      mergePeers: z.boolean().default(true),
      /** Auch die dem Hub bekannten Modell-Server beproben (assistant.model, gatekeeper.models[], media.vision — ADR-0078). */
      probeKnown: z.boolean().default(true),
    })
    .optional(),
};
