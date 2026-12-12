/**
 * EPIC-P106 T106.37 — Discovery-Feature (ADR-0011, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 * Die Routen (`presentation/discovery.routes.ts`) hängen weiter an der Routen-Registrierung des Hubs.
 * EPIC-P112 T112.39: DiscoveryIo-Defaults (node:* hinter Ports).
 */
import type { ClaudeLiveApi, DiscoveryApi } from "./application/api.ts";
import { setDiscoveryIoDefaults } from "./application/io-defaults.ts";
import { defaultOpencodeDataDir, readOpenCodeMirrorDelta } from "./application/opencode-mirror.ts";
import type { DiscoveryIo } from "./application/ports.ts";
import { dedupeDiscovered, filterDiscovered, pageDiscovered } from "./domain/dedupe.ts";
import { ClaudeLive } from "./infrastructure/claude-live.ts";
import { createNodeDiscoveryIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultDiscoveryIo(): DiscoveryIo {
  return createNodeDiscoveryIo();
}

setDiscoveryIoDefaults(defaultDiscoveryIo());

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
  setDiscoveryIoDefaults(deps.io);
  return {
    api: { dedupeDiscovered, filterDiscovered, pageDiscovered, defaultOpencodeDataDir, readOpenCodeMirrorDelta },
    claudeLive: new ClaudeLive(deps.claudeCommand),
  };
}

export type { ClaudeLiveApi } from "./application/api.ts";
export type { DiscoveryIo } from "./application/ports.ts";
export { defaultOpencodeDataDir, readOpenCodeMirrorDelta };
