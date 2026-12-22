import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { createGatekeeperFeature, type Gatekeeper, type ModellPforte } from "../features/gatekeeper/index.ts";

/**
 * EPIC-P106 T106.74: Composition Root des Gatekeepers. Die Datei-I/O des
 * Modellschlüssels und die Warnung bei unlesbarem Schlüssel gehören hierher,
 * nicht ins Feature (D2: das Feature kennt keine Pfade).
 */
export interface WireGatekeeperInput {
  /** `config.gatekeeper` — strukturell, damit die Composition die Zod-Form nicht nachbaut. */
  config: {
    enabled: boolean;
    model?: { url: string; model: string; apiKeyFile?: string | undefined } | undefined;
    timeoutMs?: number | undefined;
    minConfidence?: number | undefined;
  };
  /** Die Modell-Pforte des Hubs, falls Inferenz-Pforten konfiguriert sind. */
  pforte: ModellPforte | null;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

/** Bindet Ports an Implementierungen; null heißt „Gatekeeper aus". */
export async function wireGatekeeper(input: WireGatekeeperInput): Promise<Gatekeeper | null> {
  const { config, pforte, logger } = input;
  const apiKey = config.model?.apiKeyFile
    ? (await readFile(resolve(config.model.apiKeyFile.replace(/^~(?=\/)/, homedir())), "utf8").catch(() => "")).split("\n")[0]?.trim()
    : undefined;
  if (config.model?.apiKeyFile && !apiKey) {
    logger.warn("gatekeeper key file unreadable — model calls will fail (fail-closed)", { file: config.model.apiKeyFile });
  }
  const { gatekeeper } = createGatekeeperFeature({
    config: {
      enabled: config.enabled,
      model: config.model ? { url: config.model.url, model: config.model.model, ...(apiKey ? { apiKey } : {}), fetch } : null,
      ...(config.timeoutMs !== undefined ? { timeoutMs: config.timeoutMs } : {}),
      ...(config.minConfidence !== undefined ? { minConfidence: config.minConfidence } : {}),
    },
    pforte,
  });
  return gatekeeper;
}

/** Modell des Assistenten (Titel, Planer): eigenes Modell oder das des Gatekeepers; Schlüsseldatei wie dort gelesen. */
export async function wireAssistantModel(input: {
  assistant: { url: string; model: string; apiKeyFile?: string | undefined } | undefined;
  pforte: ModellPforte | null;
}): Promise<{ url: string; model: string; apiKey?: string; fetch: typeof fetch; pforte?: ModellPforte } | undefined> {
  const { assistant, pforte } = input;
  if (!assistant) return undefined;
  const apiKey = assistant.apiKeyFile
    ? (await readFile(resolve(assistant.apiKeyFile.replace(/^~(?=\/)/, homedir())), "utf8").catch(() => "")).split("\n")[0]?.trim()
    : undefined;
  return { url: assistant.url, model: assistant.model, fetch: (input, init) => fetch(input, init), ...(apiKey ? { apiKey } : {}), ...(pforte ? { pforte } : {}) };
}
