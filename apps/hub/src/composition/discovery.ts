/**
 * EPIC-P106 T106.37 — Composition-Bindung für discovery (ADR-0146): die Quellenliste aus der
 * Konfiguration und der Lauf-Zeiger auf `claude agents`. `@ancientvoid/core` steht hier und
 * nur hier (nur der Konfigurationstyp).
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { DiscoverySource } from "@ancientvoid/contracts";
import type { HubConfig } from "@ancientvoid/core";
import { defaultOpencodeDataDir } from "../features/discovery/application/opencode-mirror.ts";
import { codexDiscoverySource, defaultCodexDir } from "../features/discovery/infrastructure/codex.ts";
import { copilotDiscoverySource, defaultCopilotDir } from "../features/discovery/infrastructure/copilot.ts";
import { defaultHermesDir, hermesDiscoverySource } from "../features/discovery/infrastructure/hermes.ts";
import { defaultMakiDir, makiDiscoverySource } from "../features/discovery/infrastructure/maki.ts";
import { defaultOmpDir, defaultPiDir, piFamilyDiscoverySource } from "../features/discovery/infrastructure/pi-family.ts";
import {
  claudeDiscoverySource,
  cursorDiscoverySource,
  defaultClaudeDir,
  defaultCursorUserDir,
  opencodeDiscoverySource,
} from "../features/discovery/infrastructure/sources.ts";
import { createDiscoveryFeature, type ClaudeLiveApi, type DiscoveryFeature } from "../features/discovery/index.ts";

export interface DiscoveryWiring {
  feature: DiscoveryFeature;
  claudeLive: ClaudeLiveApi;
  sources: DiscoverySource[];
}

function discoverySources(config: HubConfig, claudeLive: ClaudeLiveApi): DiscoverySource[] {
  const sources: DiscoverySource[] = [];
  const claudeDir = config.discovery.claudeDir ? resolve(config.discovery.claudeDir) : defaultClaudeDir();
  const cursorUserDir = config.discovery.cursorUserDir ? resolve(config.discovery.cursorUserDir) : defaultCursorUserDir();
  if (config.discovery.claudeDir || existsSync(claudeDir)) sources.push(claudeDiscoverySource(claudeDir, config.projectRoots, claudeLive));
  if (config.discovery.cursorUserDir || existsSync(cursorUserDir)) sources.push(cursorDiscoverySource(cursorUserDir));
  const opencodeDataDir = config.discovery.opencodeDataDir ? resolve(config.discovery.opencodeDataDir) : defaultOpencodeDataDir();
  if (config.discovery.opencodeDataDir || existsSync(opencodeDataDir)) sources.push(opencodeDiscoverySource(opencodeDataDir, config.projectRoots));
  // ADR-0041: pi, oh-my-pi and maki — each only when its store exists (or is configured).
  const piDir = config.discovery.piDir ? resolve(config.discovery.piDir) : defaultPiDir();
  if (config.discovery.piDir || existsSync(piDir)) sources.push(piFamilyDiscoverySource("pi", piDir, config.projectRoots));
  const ompDir = config.discovery.ompDir ? resolve(config.discovery.ompDir) : defaultOmpDir();
  if (config.discovery.ompDir || existsSync(ompDir)) sources.push(piFamilyDiscoverySource("omp", ompDir, config.projectRoots));
  const makiDir = config.discovery.makiDir ? resolve(config.discovery.makiDir) : defaultMakiDir();
  if (config.discovery.makiDir || existsSync(makiDir)) sources.push(makiDiscoverySource(makiDir, config.projectRoots));
  // EPIC-P34 T34.8: Codex und Hermes, ebenfalls nur lesend.
  const codexDir = config.discovery.codexDir ? resolve(config.discovery.codexDir) : defaultCodexDir();
  if (config.discovery.codexDir || existsSync(codexDir)) sources.push(codexDiscoverySource(codexDir, config.projectRoots));
  const hermesDir = config.discovery.hermesDir ? resolve(config.discovery.hermesDir) : defaultHermesDir();
  if (config.discovery.hermesDir || existsSync(hermesDir)) sources.push(hermesDiscoverySource(hermesDir, config.projectRoots));
  // EPIC-P35 T35.5: Copilot-Store, ebenfalls nur lesend.
  const copilotDir = config.discovery.copilotDir ? resolve(config.discovery.copilotDir) : defaultCopilotDir();
  if (config.discovery.copilotDir || existsSync(copilotDir)) sources.push(copilotDiscoverySource(copilotDir, config.projectRoots));
  return sources;
}

/** Composition Root: baut den Lauf-Zeiger und die Quellenliste aus der Konfiguration. */
export function wireDiscovery(config: HubConfig): DiscoveryWiring {
  const feature = createDiscoveryFeature({ claudeCommand: config.discovery.claudeCommand });
  return { feature, claudeLive: feature.claudeLive, sources: discoverySources(config, feature.claudeLive) };
}
