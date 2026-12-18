/**
 * EPIC-P112 T112.24 — öffentliche Tür von dark-factory (D4).
 */
import type { LoopDarkTrail } from "@ancientvoid/contracts";
import { DarkFactory, type DarkPublication } from "./application/factory.ts";
import type { DarkConfigSchema, DarkFabric, DarkFactoryIo } from "./application/ports.ts";
import { createNodeDarkFactoryIo } from "./infrastructure/node-io.ts";

export function defaultDarkFactoryIo(): DarkFactoryIo {
  return createNodeDarkFactoryIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface DarkFactoryFeatureDeps {
  root: string;
  configPath: string;
  fabric: DarkFabric;
  configSchema: DarkConfigSchema;
  sessionState: (sessionId: string) => "alive" | "dead";
  linkTrail: (publication: DarkPublication) => Promise<LoopDarkTrail>;
  log: (line: string) => void;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeDarkFactoryIo()`. */
  io: DarkFactoryIo;
}

/** D4: genau ein Parameter. */
export function createDarkFactoryFeature(deps: DarkFactoryFeatureDeps): DarkFactory {
  return new DarkFactory({
    root: deps.root,
    configPath: deps.configPath,
    fabric: deps.fabric,
    configSchema: deps.configSchema,
    sessionState: deps.sessionState,
    linkTrail: deps.linkTrail,
    log: deps.log,
    io: deps.io,
  });
}

export type { DarkFactoryIo } from "./application/ports.ts";
export type { DarkFactoryDeps } from "./application/factory.ts";
export { DarkFactory } from "./application/factory.ts";
export { DarkTriggers } from "./application/triggers.ts";
export { darkTrails } from "./application/trails.ts";
