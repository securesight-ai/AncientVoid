/**
 * EPIC-P112 T112.13 — öffentliche Tür des Factory-Features (D4).
 */
import type { FastifyInstance } from "fastify";
import { resolveProjectRoot as defaultResolveProjectRoot } from "./infrastructure/project-path.ts";
import { registerFactoryRoutes, type FactoryRouteDeps } from "./presentation/factory.routes.ts";

/** D4: genau ein Parameter. */
export interface FactoryDeps {
  /** realpath des Projektpfads; Tests können eine Attrappe reichen. */
  resolveProjectRoot: (project: string) => Promise<string>;
}

export interface FactoryFeature {
  registerRoutes(app: FastifyInstance, deps: Omit<FactoryRouteDeps, "resolveProjectRoot">): void;
}

export function createFactoryFeature(deps: FactoryDeps): FactoryFeature {
  const resolveProjectRoot = deps.resolveProjectRoot;
  return {
    registerRoutes(app, routeDeps) {
      registerFactoryRoutes(app, { ...routeDeps, resolveProjectRoot });
    },
  };
}

/** Standardbindung für Composition. */
export function defaultFactoryDeps(): FactoryDeps {
  return { resolveProjectRoot: defaultResolveProjectRoot };
}
