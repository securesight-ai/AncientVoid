/**
 * EPIC-P112 T112.13 — öffentliche Tür des Factory-Features (D4).
 */
import type { FastifyInstance } from "fastify";
import { resolveProjectRoot } from "./infrastructure/project-path.ts";
import { registerFactoryRoutes, type FactoryRouteDeps } from "./presentation/factory.routes.ts";

/** D4: genau ein Parameter — Factory braucht derzeit keine Boot-Deps. */
export interface FactoryDeps {}

export interface FactoryFeature {
  registerRoutes(app: FastifyInstance, deps: Omit<FactoryRouteDeps, "resolveProjectRoot">): void;
}

export function createFactoryFeature(_deps: FactoryDeps): FactoryFeature {
  return {
    registerRoutes(app, deps) {
      registerFactoryRoutes(app, { ...deps, resolveProjectRoot });
    },
  };
}
