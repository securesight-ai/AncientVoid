/**
 * EPIC-P112 T112.25 — Composition verdrahtet die media-Tür (D4).
 * Aufbau des MediaJobs-Dienstes; Datei-I/O hinter MediaIo.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { PlannerModelConfig } from "../features/commands/application/model.ts";
import type { HubConfig } from "./config.ts";
import {
  createMediaFeature,
  defaultMediaIo,
  type MediaDb,
  type MediaIo,
  type MediaJobsOptions,
  type MediaSettings,
  type MediaJobs,
} from "../features/media/index.ts";

export interface MediaWiring {
  db: MediaDb;
  mc: HubConfig["media"];
  stt: HubConfig["stt"];
  dataDir: string;
  attachments: MediaJobsOptions["attachments"];
  /** Lokales Modell (commands-Planner-Konfiguration); die Netzfunktion bindet wireMedia. */
  assistantModel: PlannerModelConfig | undefined;
  settings: MediaSettings;
  tessdataDir: string | undefined;
  log: NonNullable<MediaJobsOptions["log"]>;
  /** Tests können den Port überschreiben; Production: defaultMediaIo(). */
  io?: MediaIo;
}

/** Lokale Dienste zuerst, Gemini nur für Jobs, die die Cloud erlauben (ADR-0030). */
export async function wireMedia(deps: MediaWiring): Promise<MediaJobs | undefined> {
  const visionKey = deps.mc.vision?.apiKeyFile
    ? (await readFile(resolve(deps.mc.vision.apiKeyFile.replace(/^~(?=\/)/, homedir())), "utf8").catch(() => "")).split("\n")[0]?.trim()
    : undefined;
  if (!deps.mc.enabled) return undefined;
  const io = deps.io ?? defaultMediaIo();
  return createMediaFeature({
    db: deps.db,
    io,
    options: {
      dir: resolve(deps.dataDir, "media"),
      attachments: deps.attachments,
      ...(deps.stt ? { stt: { url: deps.stt.url, fetch, timeoutMs: 15 * 60_000 } } : {}),
      ...(deps.assistantModel ? { summaryModel: { ...deps.assistantModel, fetch: deps.assistantModel.fetch ?? fetch, timeoutMs: 10 * 60_000 } } : {}),
      ...(deps.mc.vision ? { vision: { url: deps.mc.vision.url, fetch, model: deps.mc.vision.model, ...(visionKey ? { apiKey: visionKey } : {}) } } : {}),
      gemini: () => {
        const g = deps.settings.gemini();
        return g ? { ...g, fetch } : undefined;
      },
      ytDlp: deps.mc.ytDlp,
      keepSource: deps.mc.keepSource,
      limits: { maxDurationSec: deps.mc.maxDurationSec, maxBytes: deps.mc.maxBytes, maxFrames: deps.mc.maxFrames },
      tessdataDir: deps.tessdataDir,
      log: deps.log,
      io,
    },
  });
}
