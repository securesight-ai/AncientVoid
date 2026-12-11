/**
 * EPIC-P106 T106.24 — Browser-Arbeitsplatz als Feature (ADR-0059, ADR-0146): D4, genau ein Parameter,
 * Felder Pflicht. Den Playwright-Dienst bindet die Composition; ohne ihn antworten die Routen 501.
 */
import type { FastifyInstance } from "fastify";
import type { BrowserRouteDeps } from "./presentation/browser.routes.ts";
import type { BrowserApi } from "./application/api.ts";
import { registerBrowserRoutes } from "./presentation/browser.routes.ts";

export interface BrowserDeps {
  service: BrowserApi | null;
}

export interface BrowserFeature {
  /** `ctx` liefert Sessions und Anhänge, solange beide noch nicht umgezogen sind. */
  registerRoutes(app: FastifyInstance, ctx: BrowserRouteDeps): void;
}

/** D4: genau ein Parameter. */
export function createBrowserFeature(deps: BrowserDeps): BrowserFeature {
  return {
    registerRoutes(app, ctx) {
      registerBrowserRoutes(app, ctx, deps.service);
    },
  };
}
