import type { ReportingSink } from "@ancientvoid/contracts";
import { HubConfig } from "./config.ts";
import { resolveAdapterModule } from "../platform/resolve-module.ts";
import type { ReportingSinkRegistration } from "../platform/config-base.ts";

/** EPIC-P106 T106.65 — Laden der Hub-Config und der Adapter-/Sink-Module (vorher `core/platform/config.ts`). */
export interface LoadedConfig {
  config: HubConfig;
  /** Absolute path of the config file (module resolution base). */
  path: string;
}

export async function loadConfig(
  path: string,
  overrides?: Partial<HubConfig>,
): Promise<LoadedConfig> {
  const { readFile } = await import("node:fs/promises");
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    raw = "{}";
  }
  const parsed = HubConfig.parse(JSON.parse(raw));
  const config = overrides ? HubConfig.parse({ ...parsed, ...overrides }) : parsed;
  return { config, path };
}

/** T4.1: loads every enabled reporting-sink module and calls its
 * `createSink(config?)` factory. A misbehaving sink module fails loud at
 * startup (same as a misconfigured adapter) rather than silently
 * producing zero sinks — the operator explicitly opted into this via
 * config, so a typo'd module path should be visible immediately, not
 * discovered later as "digests never arrive". */
export async function loadReportingSinks(
  registrations: ReportingSinkRegistration[],
  configPath: string,
): Promise<ReportingSink[]> {
  const sinks: ReportingSink[] = [];
  for (const reg of registrations) {
    if (!reg.enabled) continue;
    const spec = await resolveAdapterModule(reg.module, configPath);
    const mod = (await import(spec)) as { createSink?: (config?: Record<string, unknown>) => ReportingSink };
    if (typeof mod.createSink !== "function") {
      throw new Error(`reporting sink module "${reg.module}" does not export createSink(config?) => ReportingSink`);
    }
    sinks.push(mod.createSink(reg.config));
  }
  return sinks;
}
