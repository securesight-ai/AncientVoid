/**
 * Chat-Fassade WP1 — Config-Feld `chat` (Teilschema der Hub-Config).
 * Wie bei anderen Features: `composition/config.ts` reiht es in `HubConfig` ein.
 *
 * `enabled` ist standardmäßig `false`: ein Hub ohne dieses Feld verhält sich exakt wie
 * bisher. Sind bei `enabled: true` Adapter oder Projekt falsch, startet der Hub nicht —
 * die Prüfung liegt in `composition/chat.ts` und nennt den Grund in einem Satz.
 */
import { z } from "zod";

function compiles(value: string): boolean {
  try {
    new RegExp(value);
    return true;
  } catch {
    return false;
  }
}

export const chatConfig = {
  chat: z
    .object({
      enabled: z.boolean().default(false),
      adapter: z.string().min(1).optional(),
      project: z.string().min(1).optional(),
      model: z.string().nullable().optional(),
      /**
       * Warteschaetzung fuer startbereite Ziele: gemessene Startlaengen pro Modell und Engine.
       * Die Quelle ist installationsspezifisch; der Hub liest nur konfigurierte Logdateien und
       * erfindet keine Dauer.
       */
      startupMetrics: z
        .object({
          sources: z
            .array(
              z.object({
                id: z.string().trim().min(1).max(64),
                adapter: z.string().trim().min(1).max(64),
                path: z.string().trim().min(1).max(500),
                start: z.string().trim().min(1).max(1000).refine(compiles, "chat.startupMetrics.sources.start ist kein gueltiger regulaerer Ausdruck"),
                ready: z.string().trim().min(1).max(1000).refine(compiles, "chat.startupMetrics.sources.ready ist kein gueltiger regulaerer Ausdruck"),
                engine: z.string().trim().min(1).max(1000).refine(compiles, "chat.startupMetrics.sources.engine ist kein gueltiger regulaerer Ausdruck").optional(),
                model: z.string().trim().min(1).max(1000).refine(compiles, "chat.startupMetrics.sources.model ist kein gueltiger regulaerer Ausdruck").optional(),
                maxAgeHours: z.number().int().min(1).max(720).default(30),
              }),
            )
            .max(32)
            .default([]),
        })
        .nullable()
        .default(null),
    })
    .nullable()
    .default(null),
};
