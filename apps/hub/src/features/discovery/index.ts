/**
 * EPIC-P106 T106.37 — Discovery-Feature (ADR-0011, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 * Die Routen (`presentation/discovery.routes.ts`) hängen weiter an der Routen-Registrierung des Hubs.
 */
import type { ClaudeLiveApi, DiscoveryApi } from "./application/api.ts";
import { readOpenCodeMirrorDelta } from "./application/opencode-mirror.ts";
import type { DiscoveryIo } from "./application/ports.ts";
import { dedupeDiscovered, filterDiscovered, pageDiscovered } from "./domain/dedupe.ts";
import { ClaudeLive } from "./infrastructure/claude-live.ts";
import { defaultOpencodeDataDir } from "./infrastructure/opencode-data-dir.ts";
import { createNodeDiscoveryIo } from "./infrastructure/node-io.ts";

export function defaultDiscoveryIo(): DiscoveryIo {
  return createNodeDiscoveryIo();
}

export interface DiscoveryDeps {
  /** Aufruf der Claude-CLI für `claude agents --json`. */
  claudeCommand: string;
  /** Datei-/SQLite-I/O — infrastructure liefert `createNodeDiscoveryIo()`. */
  io: DiscoveryIo;
}

export interface DiscoveryFeature {
  api: DiscoveryApi;
  claudeLive: ClaudeLiveApi;
}

/** D4: genau ein Parameter. */
export function createDiscoveryFeature(deps: DiscoveryDeps): DiscoveryFeature {
  return {
    api: {
      dedupeDiscovered,
      filterDiscovered,
      pageDiscovered,
      defaultOpencodeDataDir,
      readOpenCodeMirrorDelta: (dataDir, nativeId, sinceMs) => readOpenCodeMirrorDelta(dataDir, nativeId, sinceMs, deps.io),
    },
    claudeLive: new ClaudeLive(deps.claudeCommand),
  };
}

export type { ClaudeLiveApi } from "./application/api.ts";
export type { DiscoveryIo } from "./application/ports.ts";
export { defaultOpencodeDataDir, readOpenCodeMirrorDelta };
