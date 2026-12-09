// EPIC-P106 T106.33: Komposition für media — Aufbau des MediaJobs-Dienstes (D4: ein Parameter, Deps-Typ hier).
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { HubConfig } from "@ancientvoid/core";
import { MediaJobs, type MediaJobsOptions } from "../features/media/application/jobs.ts";
import type { MediaDb, MediaSettings } from "../features/media/application/ports.ts";

export interface MediaWiring {
  db: MediaDb;
  mc: HubConfig["media"];
  stt: HubConfig["stt"];
  dataDir: string;
  attachments: MediaJobsOptions["attachments"];
  assistantModel: MediaJobsOptions["summaryModel"];
  settings: MediaSettings;
  tessdataDir: string | undefined;
  log: NonNullable<MediaJobsOptions["log"]>;
}

/** Lokale Dienste zuerst, Gemini nur für Jobs, die die Cloud erlauben (ADR-0030). */
export async function wireMedia(deps: MediaWiring): Promise<MediaJobs | undefined> {
  const visionKey = deps.mc.vision?.apiKeyFile
    ? (await readFile(resolve(deps.mc.vision.apiKeyFile.replace(/^~(?=\/)/, homedir())), "utf8").catch(() => "")).split("\n")[0]?.trim()
    : undefined;
  if (!deps.mc.enabled) return undefined;
  return new MediaJobs(deps.db, {
    dir: resolve(deps.dataDir, "media"),
    attachments: deps.attachments,
    ...(deps.stt ? { stt: { url: deps.stt.url, timeoutMs: 15 * 60_000 } } : {}),
    ...(deps.assistantModel ? { summaryModel: { ...deps.assistantModel, timeoutMs: 10 * 60_000 } } : {}),
    ...(deps.mc.vision ? { vision: { url: deps.mc.vision.url, model: deps.mc.vision.model, ...(visionKey ? { apiKey: visionKey } : {}) } } : {}),
    gemini: () => deps.settings.gemini(),
    ytDlp: deps.mc.ytDlp,
    keepSource: deps.mc.keepSource,
    limits: { maxDurationSec: deps.mc.maxDurationSec, maxBytes: deps.mc.maxBytes, maxFrames: deps.mc.maxFrames },
    tessdataDir: deps.tessdataDir,
    log: deps.log,
  });
}
