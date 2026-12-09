/**
 * EPIC-P106 T106.37 — Discovery-Feature (ADR-0011, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 * Die Routen (`presentation/discovery.routes.ts`) hängen weiter an der Routen-Registrierung des Hubs.
 */
import type { ClaudeLiveApi, DiscoveryApi } from "./application/api.ts";
import { dedupeDiscovered, filterDiscovered, pageDiscovered } from "./domain/dedupe.ts";
import { ClaudeLive } from "./infrastructure/claude-live.ts";
import { defaultOpencodeDataDir, readOpenCodeMirrorDelta } from "./application/opencode-mirror.ts";

export interface DiscoveryDeps {
  /** Aufruf der Claude-CLI für `claude agents --json`. */
  claudeCommand: string;
}

export interface DiscoveryFeature {
  api: DiscoveryApi;
  claudeLive: ClaudeLiveApi;
}

/** D4: genau ein Parameter. */
export function createDiscoveryFeature(deps: DiscoveryDeps): DiscoveryFeature {
  return {
    api: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta },
    claudeLive: new ClaudeLive(deps.claudeCommand),
  };
}

export type {
  ClaudeLiveApi,
  ClaudeLiveSession,
  DiscoveryApi,
  MirrorEventInput,
  OpenCodeMirrorInfo,
} from "./application/api.ts";
