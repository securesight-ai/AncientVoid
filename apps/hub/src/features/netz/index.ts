/**
 * EPIC-P110 T110.7 — Feature netz (ADR-0154, ADR-0146, ADR-0173): D4, genau ein Parameter, Felder Pflicht.
 * Messwerte, Stempel, Soll und die Abzüge kommen über Ports aus der Composition.
 */
import type { FastifyInstance } from "fastify";
import { createNetzDiensteReader } from "./application/dienste.ts";
import type { NetzAbzugPort, NetzMesswertPort, NetzSoll, NetzStempelPort } from "./application/ports.ts";
import { createNetzReader } from "./application/state.ts";
import { registerNetzRoutes } from "./presentation/routes.ts";

export interface NetzDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; Backups stehen mit `lastOk: null` im Bericht, ohne Alarm. */
  stempel: NetzStempelPort | null;
  soll: NetzSoll;
  abzug: NetzAbzugPort;
  /** false = kein Sammler läuft; die Berichte nennen `abzug` als fehlende Quelle. */
  sammelt: boolean;
  now(): Date;
}

export interface NetzFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createNetzFeature(deps: NetzDeps): NetzFeature {
  const reader = createNetzReader({ messwert: deps.messwert, stempel: deps.stempel, soll: deps.soll, abzug: deps.abzug, sammelt: deps.sammelt, now: deps.now });
  const dienste = createNetzDiensteReader({ abzug: deps.abzug, soll: deps.soll, sammelt: deps.sammelt });
  return {
    registerRoutes(app) {
      registerNetzRoutes(app, reader, dienste);
    },
  };
}
