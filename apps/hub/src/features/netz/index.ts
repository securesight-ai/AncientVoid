/**
 * EPIC-P110 T110.7 — Feature netz (ADR-0154, ADR-0146, ADR-0173): D4, genau ein Parameter, Felder Pflicht.
 * Messwerte, Stempel, die Soll-Datei und die Abzüge kommen über Ports aus der Composition.
 */
import type { NetzDatenorte } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { createNetzDatenorteReader } from "./application/datenorte.ts";
import { createNetzDiensteReader } from "./application/dienste.ts";
import type { NetzAbzugPort, NetzMesswertPort, NetzSoll, NetzStempelPort } from "./application/ports.ts";
import { createNetzReader } from "./application/state.ts";
import { registerNetzRoutes } from "./presentation/routes.ts";

export interface NetzDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; Backups stehen mit `lastOk: null` im Bericht, ohne Alarm. */
  stempel: NetzStempelPort | null;
  /** Die Soll-Liste des Zustandsberichts — der Auszug der Soll-Datei. */
  soll: NetzSoll;
  /** Die Soll-Datei mit ihren Datenorten. */
  datei: NetzDatenorte;
  abzug: NetzAbzugPort;
  /** false = kein Sammler läuft; die Berichte nennen `abzug` als fehlende Quelle. */
  sammelt: boolean;
  now(): Date;
}

export interface NetzFeature {
  registerRoutes(app: FastifyInstance): void;
}

export function createNetzFeature(deps: NetzDeps): NetzFeature {
  return {
    registerRoutes(app) {
      registerNetzRoutes(app, {
        reader: createNetzReader({ messwert: deps.messwert, stempel: deps.stempel, soll: deps.soll, abzug: deps.abzug, sammelt: deps.sammelt, now: deps.now }),
        dienste: createNetzDiensteReader({ abzug: deps.abzug, soll: deps.soll, sammelt: deps.sammelt }),
        datenorte: createNetzDatenorteReader({ datei: deps.datei, abzug: deps.abzug, stempel: deps.stempel ?? { fehlendeQuellen: [], lastOk: () => null }, sammelt: deps.sammelt }),
      });
    },
  };
}
