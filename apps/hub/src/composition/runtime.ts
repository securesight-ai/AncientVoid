/**
 * Composition: Laufzeit-Grundlage des Hubs (aus legacy.ts gelöst, EPIC-P106 T106.67): Konfiguration,
 * Datenverzeichnis samt Prozess-Sperre, Logger, Metriken. Das sind die Umgebungswerte, die jede
 * Verdrahtung braucht — keine Dienste.
 */
import { chmodSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createJsonLogger } from "../shared/logging/index.ts";
import { loadConfig } from "./config-load.ts";
import { acquireHubPidLock } from "./datadir-lock.ts";
import { InMemoryMetrics } from "./metrics.ts";

let releaseHubPidLock: (() => Promise<void>) | undefined;

/** Für den Fehlerpfad in main.ts: gibt die Sperre frei, falls der Boot nach dem Anlegen scheitert. */
export function getReleaseHubPidLock(): (() => Promise<void>) | undefined {
  return releaseHubPidLock;
}

export async function bootRuntime() {
  // Hub data includes local credentials and user content; future files,
  // WAL/SHM sidecars, worker logs and attachment directories stay private.
  process.umask(0o077);
  const configPath = resolve(process.env.ANCIENTVOID_CONFIG ?? "hub.config.json");
  const { config } = await loadConfig(configPath);
  const dataDir = resolve(config.dataDir);
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  chmodSync(dataDir, 0o700);
  releaseHubPidLock = await acquireHubPidLock(dataDir);
  const logger = createJsonLogger({ fields: { service: "ancientvoid-hub" } });
  // M-2 (red-team review, 2026-09-18, T4.10): ein leeres projectRoots ist ein ehrlich dokumentierter
  // Standard (isProjectPathAllowed() lässt dann jeden Pfad zu), war beim Start aber still — anders als
  // jeder andere sicherheitsrelevante Standard (ANCIENTVOID_EXPOSE, WebAuthn-rpId nur localhost).
  if (config.projectRoots.length === 0) {
    logger.warn(
      "projectRoots is empty — any authenticated device can start a session against ANY filesystem path the hub process can read. Set projectRoots in hub.config.json to restrict this.",
    );
  }
  return { configPath, config, dataDir, logger, metrics: new InMemoryMetrics(), startedAt: Date.now() };
}
