/**
 * EPIC-P110 T110.7 — Feature netz (ADR-0154, ADR-0146): D4, genau ein Parameter, Felder Pflicht.
 * Messwerte, Stempel und Soll kommen über Ports aus der Composition.
 */
import type { FastifyInstance } from "fastify";
import type { NetzMesswertPort, NetzSoll, NetzStempelPort } from "./application/ports.ts";
import { createNetzReader } from "./application/state.ts";
import { registerNetzRoutes } from "./presentation/routes.ts";
import type { DiensteSammler } from "./infrastructure/dienste.ts";
import type { SsdSammler } from "./infrastructure/ssd.ts";

export interface NetzDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; Backups stehen mit `lastOk: null` im Bericht, ohne Alarm. */
  stempel: NetzStempelPort | null;
  /** Sammler für Dienste. */
  dienste: DiensteSammler | null;
  /** Sammler für SSD-Dateien. */
  ssd: SsdSammler | null;
  soll: NetzSoll;
  now(): Date;
}

export interface NetzFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createNetzFeature(deps: NetzDeps): NetzFeature {
  const reader = createNetzReader({ 
    messwert: deps.messwert, 
    stempel: deps.stempel, 
    dienste: deps.dienste ?? undefined,
    ssd: deps.ssd ?? undefined,
    soll: deps.soll, 
    now: deps.now 
  });
  return {
    registerRoutes(app) {
      registerNetzRoutes(app, reader);
    },
  };
}
