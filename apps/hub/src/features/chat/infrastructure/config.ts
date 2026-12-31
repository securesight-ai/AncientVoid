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
      /**
       * ADR-0199: die lokalen Modelle, zwischen denen der Chat umschaltet. Ohne Eintrag bietet er keinen Wechsel an, und
       * nichts wartet. `start` ist der ganze Befehl als Liste — es läuft keine Shell, und keine Anfrage ergänzt etwas.
       */
      engines: z
        .object({
          adapters: z.array(z.string().trim().min(1).max(64)).min(1).max(16),
          list: z
            .array(
              z.object({
                id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "chat.engines.list.id: nur a-z, 0-9 und Bindestrich"),
                label: z.string().trim().min(1).max(64),
                unit: z.string().regex(/^[A-Za-z0-9@_.-]{1,120}\.service$/, "chat.engines.list.unit ist kein systemd-Dienst"),
                start: z.array(z.string().min(1).max(500)).min(1).max(16),
                models: z.record(z.string().min(1).max(64), z.string().min(1).max(200)).default({}),
              }),
            )
            .min(1)
            .max(16)
            .refine((list) => new Set(list.map((engine) => engine.id)).size === list.length, "chat.engines.list: jede id nur einmal"),
        })
        .nullable()
        .default(null),
    })
    .nullable()
    .default(null),
};
